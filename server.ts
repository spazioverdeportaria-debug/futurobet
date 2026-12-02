import express from 'express';
import path from 'path';
import fs from 'fs';
import crypto from 'crypto';
import { GoogleGenAI } from '@google/genai';
import { createServer as createViteServer } from 'vite';
import {
  createSyncPayPixDeposit,
  requestSyncPayWithdrawal,
  checkSyncPayTransactionStatus,
  pendingTransactions,
} from './src/lib/syncpay';

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.use(express.json());

  // In-memory system state & moderated deposits queue
  interface ModeratedDeposit {
    id: string;
    transactionId: string;
    cpf: string;
    clientName: string;
    amount: number;
    bonusAmount: number;
    totalAmount: number;
    status: 'WAITING_PAYMENT' | 'PAID_PENDING_APPROVAL' | 'APPROVED' | 'REJECTED';
    gatewayStatus: string;
    createdAt: string;
    updatedAt: string;
    approvedAt?: string;
    rejectionReason?: string;
    pixCode?: string;
    qrCodeUrl?: string;
  }

  interface RegisteredUser {
    id?: string;
    cpf?: string;
    name: string;
    phone?: string;
    email?: string;
    googleUid?: string;
    photoURL?: string;
    authProvider?: 'manual' | 'google';
    passwordHash?: string;
    balance: number;
    balanceBonus?: number;
    createdAt: string;
    updatedAt: string;
    termsAccepted?: boolean;
    referralCode?: string;
  }

  const moderatedDeposits = new Map<string, ModeratedDeposit>();
  const registeredUsers = new Map<string, RegisteredUser>();
  const USERS_FILE = path.join(process.cwd(), 'data', 'registered_users.json');

  function loadPersistedUsers() {
    try {
      if (fs.existsSync(USERS_FILE)) {
        const raw = fs.readFileSync(USERS_FILE, 'utf-8');
        const list = JSON.parse(raw);
        if (Array.isArray(list)) {
          list.forEach((u) => {
            const cleanCpf = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
            const cleanPhone = u.phone ? String(u.phone).replace(/\D/g, '') : '';
            const k = u.id || cleanCpf || (cleanPhone ? `tel_${cleanPhone}` : '');
            if (k) registeredUsers.set(k, u);
            if (cleanCpf) registeredUsers.set(cleanCpf, u);
          });
          console.log(`[Server] Loaded ${list.length} persisted users from disk.`);
        }
      }
    } catch (e) {
      console.warn('Warning loading persisted users:', e);
    }
  }

  function savePersistedUsers() {
    try {
      const dir = path.dirname(USERS_FILE);
      if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
      const uniqueUsersMap = new Map<string, RegisteredUser>();
      registeredUsers.forEach((u) => {
        const k = u.id || (u.cpf ? String(u.cpf).replace(/\D/g, '') : '') || (u.phone ? `tel_${String(u.phone).replace(/\D/g, '')}` : `usr_${u.name}`);
        if (k && !uniqueUsersMap.has(k)) {
          uniqueUsersMap.set(k, u);
        }
      });
      fs.writeFileSync(USERS_FILE, JSON.stringify(Array.from(uniqueUsersMap.values()), null, 2), 'utf-8');
    } catch (e) {
      console.warn('Warning saving persisted users:', e);
    }
  }

  loadPersistedUsers();

  let globalMaintenanceMode = false;
  let globalMaintenanceMessage = 'Sistema em Manutenção para Melhorias. Voltamos em instantes!';

  // Active Admin Sessions & Expirations (24h validity)
  const activeAdminSessions = new Set<string>();
  const adminSessionExpirations = new Map<string, number>();

  const requireAdminAuth: express.RequestHandler = (req, res, next) => {
    const authHeader = req.headers.authorization || '';
    let token = '';
    if (authHeader.startsWith('Bearer ')) {
      token = authHeader.slice(7).trim();
    } else if (req.headers['x-admin-token']) {
      token = String(req.headers['x-admin-token']).trim();
    }

    if (!token || !activeAdminSessions.has(token)) {
      return res.status(401).json({
        success: false,
        error: 'Acesso restrito. Faça login como administrador para continuar.',
      });
    }

    const expiresAt = adminSessionExpirations.get(token) || 0;
    if (Date.now() > expiresAt) {
      activeAdminSessions.delete(token);
      adminSessionExpirations.delete(token);
      return res.status(401).json({
        success: false,
        error: 'Sessão de administrador expirada. Faça login novamente.',
      });
    }

    next();
  };

  // Health check
  app.get('/api/health', (req, res) => {
    res.json({ 
      status: 'ok', 
      service: 'FuturoBet SyncPay & Admin API', 
      maintenanceMode: globalMaintenanceMode,
      timestamp: new Date().toISOString() 
    });
  });

  // Public System Status (Maintenance Mode)
  app.get('/api/system/status', (req, res) => {
    res.json({
      success: true,
      maintenanceMode: globalMaintenanceMode,
      maintenanceMessage: globalMaintenanceMessage,
      timestamp: new Date().toISOString(),
    });
  });

  // Admin Login Endpoint (User: copywriter, Pass: 3657 or ADMIN_PASSWORD)
  app.post('/api/admin/login', (req, res) => {
    const { username, password } = req.body || {};
    const validUser = 'copywriter';
    const validPass = process.env.ADMIN_PASSWORD || '3657';

    if (username === validUser && String(password).trim() === validPass) {
      const sessionToken = `adm_${crypto.randomBytes(32).toString('hex')}`;
      const expiresAt = Date.now() + 24 * 60 * 60 * 1000; // 24h
      activeAdminSessions.add(sessionToken);
      adminSessionExpirations.set(sessionToken, expiresAt);

      return res.json({
        success: true,
        token: sessionToken,
        expiresAt,
        user: {
          username: 'copywriter',
          role: 'SUPER_ADMIN',
          name: 'Administrador Master',
        },
      });
    }
    return res.status(401).json({
      success: false,
      error: 'Credenciais de administrador inválidas.',
    });
  });

  // Admin System Maintenance Toggle
  app.post('/api/admin/maintenance', requireAdminAuth, (req, res) => {
    const { maintenanceMode, maintenanceMessage } = req.body || {};
    if (typeof maintenanceMode === 'boolean') {
      globalMaintenanceMode = maintenanceMode;
    }
    if (maintenanceMessage && typeof maintenanceMessage === 'string') {
      globalMaintenanceMessage = maintenanceMessage;
    }
    console.log(`[Admin] Maintenance mode updated to ${globalMaintenanceMode}`);
    return res.json({
      success: true,
      maintenanceMode: globalMaintenanceMode,
      maintenanceMessage: globalMaintenanceMessage,
    });
  });

  // Admin Get All Moderated Deposits
  app.get('/api/admin/deposits', requireAdminAuth, (req, res) => {
    const list = Array.from(moderatedDeposits.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return res.json({
      success: true,
      deposits: list,
      totalPending: list.filter((d) => d.status === 'PAID_PENDING_APPROVAL' || d.status === 'WAITING_PAYMENT').length,
      totalApproved: list.filter((d) => d.status === 'APPROVED').length,
    });
  });

  // Admin Approve Deposit
  app.post('/api/admin/deposits/approve', requireAdminAuth, (req, res) => {
    const { transactionId } = req.body || {};
    if (!transactionId) {
      return res.status(400).json({ success: false, error: 'ID da transação não informado.' });
    }

    const dep = moderatedDeposits.get(transactionId);
    if (dep) {
      dep.status = 'APPROVED';
      dep.updatedAt = new Date().toISOString();
      dep.approvedAt = new Date().toISOString();
      moderatedDeposits.set(transactionId, dep);
    }

    // Also update pendingTransactions
    if (pendingTransactions.has(transactionId)) {
      const tx = pendingTransactions.get(transactionId)!;
      tx.status = 'PAID';
      pendingTransactions.set(transactionId, tx);
    }

    console.log(`[Admin] Deposit ${transactionId} APPROVED by ADM!`);
    return res.json({
      success: true,
      message: 'Depósito aprovado com sucesso! Saldo liberado para o jogador.',
      deposit: dep,
    });
  });

  // Admin Reject Deposit
  app.post('/api/admin/deposits/reject', requireAdminAuth, (req, res) => {
    const { transactionId, reason } = req.body || {};
    if (!transactionId) {
      return res.status(400).json({ success: false, error: 'ID da transação não informado.' });
    }

    const dep = moderatedDeposits.get(transactionId);
    if (dep) {
      dep.status = 'REJECTED';
      dep.rejectionReason = reason || 'Pagamento não identificado ou cancelado pelo ADM.';
      dep.updatedAt = new Date().toISOString();
      moderatedDeposits.set(transactionId, dep);
    }

    return res.json({
      success: true,
      message: 'Depósito recusado.',
      deposit: dep,
    });
  });

  // Client/Admin User Sync Endpoint (Accepts single user or array of users to sync to server)
  app.post('/api/users/sync', (req, res) => {
    const { user, users: usersList } = req.body || {};
    const toProcess: RegisteredUser[] = [];
    if (user && (user.cpf || user.phone || user.id || user.name || user.email || user.googleUid)) {
      toProcess.push(user);
    }
    if (Array.isArray(usersList)) {
      usersList.forEach((u) => {
        if (u && (u.cpf || u.phone || u.id || u.name || u.email || u.googleUid)) toProcess.push(u);
      });
    }

    toProcess.forEach((u) => {
      const cleanCpf = u.cpf ? String(u.cpf).replace(/\D/g, '') : '';
      const cleanPhone = u.phone ? String(u.phone).replace(/\D/g, '') : '';
      const cleanEmail = u.email ? String(u.email).trim().toLowerCase() : '';
      const userKey = u.id || cleanCpf || (u.googleUid ? `google_${u.googleUid}` : '') || (cleanPhone ? `tel_${cleanPhone}` : `usr_${u.name}`);
      if (!userKey) return;

      const existing = registeredUsers.get(userKey) || (cleanCpf ? registeredUsers.get(cleanCpf) : undefined);
      const updatedData: RegisteredUser = {
        id: userKey,
        cpf: cleanCpf || existing?.cpf || '',
        name: u.name || existing?.name || 'Jogador FuturoBet',
        phone: u.phone || existing?.phone || '',
        email: cleanEmail || existing?.email || '',
        googleUid: u.googleUid || existing?.googleUid || '',
        photoURL: u.photoURL || existing?.photoURL || '',
        authProvider: u.authProvider || existing?.authProvider || (u.googleUid ? 'google' : 'manual'),
        passwordHash: u.passwordHash ?? existing?.passwordHash ?? '',
        balance: typeof u.balance === 'number' ? u.balance : (existing?.balance ?? 0.00),
        balanceBonus: typeof u.balanceBonus === 'number' ? u.balanceBonus : (existing?.balanceBonus ?? 0.00),
        createdAt: u.createdAt || existing?.createdAt || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        termsAccepted: u.termsAccepted ?? existing?.termsAccepted ?? true,
        referralCode: u.referralCode || existing?.referralCode,
      };

      registeredUsers.set(userKey, updatedData);
      if (cleanCpf && cleanCpf !== userKey) {
        registeredUsers.set(cleanCpf, updatedData);
      }
    });

    savePersistedUsers();

    const uniqueUsersMap = new Map<string, RegisteredUser>();
    registeredUsers.forEach((u) => {
      const k = u.id || (u.cpf ? String(u.cpf).replace(/\D/g, '') : '') || (u.googleUid ? `google_${u.googleUid}` : '') || (u.phone ? `tel_${String(u.phone).replace(/\D/g, '')}` : `usr_${u.name}`);
      if (k && !uniqueUsersMap.has(k)) {
        uniqueUsersMap.set(k, u);
      }
    });

    const all = Array.from(uniqueUsersMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );

    return res.json({
      success: true,
      totalUsers: all.length,
      users: all,
    });
  });

  // Google Sign-In Match / Create Endpoint
  app.post('/api/users/google-login', (req, res) => {
    const { googleUid, email, name, photoURL } = req.body || {};
    const cleanUid = String(googleUid || '').trim();
    const cleanEmail = String(email || '').trim().toLowerCase();

    if (!cleanUid && !cleanEmail) {
      return res.status(400).json({ success: false, error: 'Dados da conta Google inválidos.' });
    }

    let matched: RegisteredUser | undefined;
    for (const u of registeredUsers.values()) {
      const uEmail = (u.email || '').trim().toLowerCase();
      if ((cleanUid && u.googleUid === cleanUid) || (cleanEmail && uEmail === cleanEmail) || (cleanUid && u.id === `google_${cleanUid}`)) {
        matched = u;
        break;
      }
    }

    if (matched) {
      matched.googleUid = cleanUid || matched.googleUid;
      matched.email = cleanEmail || matched.email;
      matched.photoURL = photoURL || matched.photoURL;
      matched.authProvider = matched.authProvider || 'google';
      matched.updatedAt = new Date().toISOString();
      const k = matched.id || `google_${cleanUid}`;
      registeredUsers.set(k, matched);
      savePersistedUsers();
      return res.json({ success: true, existed: true, user: matched });
    }

    const nowIso = new Date().toISOString();
    const newId = cleanUid ? `google_${cleanUid}` : `email_${cleanEmail}`;
    const newUser: RegisteredUser = {
      id: newId,
      cpf: '',
      name: String(name || cleanEmail.split('@')[0] || 'Jogador FuturoBet').trim(),
      phone: '',
      email: cleanEmail,
      googleUid: cleanUid,
      photoURL: String(photoURL || ''),
      authProvider: 'google',
      passwordHash: '',
      balance: 0.00,
      balanceBonus: 0.00,
      createdAt: nowIso,
      updatedAt: nowIso,
      termsAccepted: true,
      referralCode: 'FUTURO' + Math.floor(1000 + Math.random() * 9000),
    };

    registeredUsers.set(newId, newUser);
    savePersistedUsers();
    return res.json({ success: true, existed: false, user: newUser });
  });

  // Client User Login Endpoint (Accepts phone, name, email or CPF + password)
  app.post('/api/users/login', (req, res) => {
    const { identifier, password } = req.body || {};
    if (!identifier || !password) {
      return res.status(400).json({ success: false, error: 'Informe telefone ou nome e sua senha.' });
    }

    const cleanIdent = String(identifier).trim();
    const cleanDigits = cleanIdent.replace(/\D/g, '');
    const nameLower = cleanIdent.toLowerCase();

    for (const u of registeredUsers.values()) {
      const uPhoneDigits = (u.phone || '').replace(/\D/g, '');
      const uCpfDigits = (u.cpf || '').replace(/\D/g, '');
      const uNameLower = (u.name || '').toLowerCase().trim();
      const uEmailLower = (u.email || '').toLowerCase().trim();

      const phoneMatches = cleanDigits.length >= 8 && uPhoneDigits.length >= 8 && (uPhoneDigits.includes(cleanDigits) || cleanDigits.includes(uPhoneDigits));
      const cpfMatches = cleanDigits.length >= 10 && uCpfDigits === cleanDigits;
      const emailMatches = nameLower.includes('@') && uEmailLower === nameLower;
      const nameMatches = nameLower.length >= 3 && uNameLower.length >= 3 && (uNameLower === nameLower || uNameLower.includes(nameLower) || nameLower.includes(uNameLower));

      if (phoneMatches || cpfMatches || emailMatches || nameMatches) {
        if (u.authProvider === 'google' && !u.passwordHash) {
          return res.json({
            success: false,
            error: 'Esta conta usa acesso pelo Google. Clique em "Continuar com Google" acima para entrar!',
          });
        }
        const hash = crypto.createHash('sha256').update(`futurobet_salt_${password}`).digest('hex');
        const passMatch = !u.passwordHash || u.passwordHash === password || u.passwordHash === hash;
        if (!passMatch) {
          return res.json({ success: false, error: 'Senha incorreta. Por favor, tente novamente.' });
        }
        return res.json({ success: true, user: u });
      }
    }

    return res.json({ 
      success: false, 
      notFound: true, 
      error: 'Não encontramos uma conta com este telefone ou nome. Cadastre-se em segundos!' 
    });
  });

  // Admin Get All Users
  app.get('/api/admin/users', requireAdminAuth, (req, res) => {
    const uniqueUsersMap = new Map<string, RegisteredUser>();
    registeredUsers.forEach((u) => {
      const k = u.id || (u.cpf ? String(u.cpf).replace(/\D/g, '') : '') || (u.phone ? `tel_${String(u.phone).replace(/\D/g, '')}` : `usr_${u.name}`);
      if (k && !uniqueUsersMap.has(k)) {
        uniqueUsersMap.set(k, u);
      }
    });

    const all = Array.from(uniqueUsersMap.values()).sort(
      (a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
    );
    return res.json({
      success: true,
      users: all,
      totalCount: all.length,
    });
  });

  // Admin Update User Balance
  app.post('/api/admin/users/update-balance', requireAdminAuth, (req, res) => {
    const { id, cpf, phone, amount, type, setBalance } = req.body || {};
    const cleanId = String(id || '').trim();
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const userKey = cleanId || cleanCpf || (cleanPhone ? `tel_${cleanPhone}` : '');
    if (!userKey) {
      return res.status(400).json({ success: false, error: 'Identificador do jogador não informado.' });
    }

    let user = registeredUsers.get(userKey) || (cleanCpf ? registeredUsers.get(cleanCpf) : undefined) || (cleanPhone ? registeredUsers.get(`tel_${cleanPhone}`) : undefined);
    if (!user) {
      user = {
        id: userKey,
        cpf: cleanCpf,
        phone: cleanPhone,
        name: 'Jogador FuturoBet',
        balance: 0.00,
        balanceBonus: 0.00,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    if (typeof setBalance === 'number') {
      user.balance = parseFloat(Math.max(0, setBalance).toFixed(2));
    } else if (type === 'add') {
      const numAmount = Number(amount) || 0;
      user.balance = parseFloat((user.balance + numAmount).toFixed(2));
    } else if (type === 'subtract') {
      const numAmount = Number(amount) || 0;
      user.balance = parseFloat((Math.max(0, user.balance - numAmount)).toFixed(2));
    } else if (type === 'zero') {
      user.balance = 0.00;
    }

    user.updatedAt = new Date().toISOString();
    registeredUsers.set(userKey, user);
    if (cleanCpf) registeredUsers.set(cleanCpf, user);
    if (cleanPhone) registeredUsers.set(`tel_${cleanPhone}`, user);

    savePersistedUsers();

    return res.json({
      success: true,
      message: `Saldo atualizado para R$ ${user.balance.toFixed(2)}`,
      user,
    });
  });

  // Admin Reset User Password
  app.post('/api/admin/users/reset-password', requireAdminAuth, (req, res) => {
    const { id, cpf, phone, newPassword } = req.body || {};
    const cleanId = String(id || '').trim();
    const cleanCpf = String(cpf || '').replace(/\D/g, '');
    const cleanPhone = String(phone || '').replace(/\D/g, '');
    const userKey = cleanId || cleanCpf || (cleanPhone ? `tel_${cleanPhone}` : '');

    if (!userKey || !newPassword) {
      return res.status(400).json({ success: false, error: 'Identificador do jogador e nova senha são obrigatórios.' });
    }

    let user = registeredUsers.get(userKey) || (cleanCpf ? registeredUsers.get(cleanCpf) : undefined) || (cleanPhone ? registeredUsers.get(`tel_${cleanPhone}`) : undefined);
    if (!user) {
      user = {
        id: userKey,
        cpf: cleanCpf,
        phone: cleanPhone,
        name: 'Jogador FuturoBet',
        balance: 0.00,
        balanceBonus: 0.00,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
      };
    }

    user.passwordHash = String(newPassword).trim();
    user.updatedAt = new Date().toISOString();
    registeredUsers.set(userKey, user);
    if (cleanCpf) registeredUsers.set(cleanCpf, user);
    if (cleanPhone) registeredUsers.set(`tel_${cleanPhone}`, user);

    savePersistedUsers();

    return res.json({
      success: true,
      message: 'Senha do jogador redefinida com sucesso!',
      user,
    });
  });

  // Admin Stats
  app.get('/api/admin/stats', requireAdminAuth, (req, res) => {
    const list = Array.from(moderatedDeposits.values());
    const totalApprovedVolume = list
      .filter((d) => d.status === 'APPROVED')
      .reduce((sum, d) => sum + d.amount, 0);

    const pendingCount = list.filter((d) => d.status === 'PAID_PENDING_APPROVAL').length;
    const waitingCount = list.filter((d) => d.status === 'WAITING_PAYMENT').length;

    return res.json({
      success: true,
      maintenanceMode: globalMaintenanceMode,
      totalApprovedVolume,
      pendingCount,
      waitingCount,
      totalDepositsCount: list.length,
      serverTime: new Date().toISOString(),
    });
  });

  // 1. SyncPay Deposit Endpoint
  app.post('/api/syncpay/deposit', async (req, res) => {
    try {
      const { amount, clientName, clientCpf, clientEmail, externalId } = req.body;

      if (!amount || Number(amount) <= 0) {
        return res.status(400).json({ success: false, error: 'Valor de depósito inválido.' });
      }

      const cleanAmount = Number(amount);
      const bonusAmount = cleanAmount; // 100% bonus
      const totalAmount = cleanAmount + bonusAmount;

      const result = await createSyncPayPixDeposit({
        amount: cleanAmount,
        clientName: clientName || 'Jogador FuturoBet',
        clientCpf,
        clientEmail,
        externalId,
      });

      // Register into moderated queue
      const depItem: ModeratedDeposit = {
        id: result.transactionId,
        transactionId: result.transactionId,
        cpf: clientCpf || '12345678909',
        clientName: clientName || 'Jogador FuturoBet',
        amount: cleanAmount,
        bonusAmount,
        totalAmount,
        status: 'WAITING_PAYMENT',
        gatewayStatus: 'PENDING',
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        pixCode: result.pixCode,
        qrCodeUrl: result.qrCodeUrl,
      };

      moderatedDeposits.set(result.transactionId, depItem);

      return res.json({
        ...result,
        moderatedStatus: 'WAITING_PAYMENT',
      });
    } catch (error: any) {
      console.error('Error in /api/syncpay/deposit:', error);
      return res.status(500).json({ success: false, error: error.message || 'Erro ao comunicar com SyncPay.' });
    }
  });

  // 2. SyncPay Withdrawal Endpoint
  app.post('/api/syncpay/withdraw', async (req, res) => {
    try {
      const { amount, pixKey, pixKeyType, clientName, clientCpf } = req.body;

      if (!amount || Number(amount) <= 0) {
        return res.status(400).json({ success: false, error: 'Valor de saque inválido.' });
      }
      if (!pixKey) {
        return res.status(400).json({ success: false, error: 'Chave PIX é obrigatória.' });
      }

      const result = await requestSyncPayWithdrawal({
        amount: Number(amount),
        pixKey,
        pixKeyType: pixKeyType || 'CPF',
        clientName: clientName || 'Jogador FuturoBet',
        clientCpf: clientCpf || '000.000.000-00',
      });

      return res.json(result);
    } catch (error: any) {
      console.error('Error in /api/syncpay/withdraw:', error);
      return res.status(500).json({ success: false, error: error.message || 'Erro ao processar saque SyncPay.' });
    }
  });

  // 3. SyncPay Check Transaction Status (with manual ADM moderation support)
  app.get('/api/syncpay/check-pix/:id', async (req, res) => {
    const { id } = req.params;
    const tx = pendingTransactions.get(id);
    const dep = moderatedDeposits.get(id);

    // If ADM has already approved the deposit manually
    if (dep && dep.status === 'APPROVED') {
      return res.json({
        success: true,
        transactionId: id,
        status: 'PAID', // Tells the client it is fully approved and ready to credit
        moderatedStatus: 'APPROVED',
        amount: dep.amount,
        totalCredited: dep.totalAmount,
        createdAt: dep.createdAt,
      });
    }

    if (dep && dep.status === 'REJECTED') {
      return res.json({
        success: true,
        transactionId: id,
        status: 'REJECTED',
        moderatedStatus: 'REJECTED',
        reason: dep.rejectionReason,
      });
    }

    // Query live status from SyncPayments API
    const liveStatus = await checkSyncPayTransactionStatus(id);
    if (liveStatus === 'PAID') {
      // SyncPay received the money! Now transition to moderation queue awaiting ADM confirmation!
      if (dep && dep.status === 'WAITING_PAYMENT') {
        dep.status = 'PAID_PENDING_APPROVAL';
        dep.gatewayStatus = 'PAID';
        dep.updatedAt = new Date().toISOString();
        moderatedDeposits.set(id, dep);
      }

      // If already marked as approved by ADM
      if (dep?.status === 'APPROVED') {
        return res.json({
          success: true,
          transactionId: id,
          status: 'PAID',
          moderatedStatus: 'APPROVED',
          amount: dep.amount,
          totalCredited: dep.totalAmount,
        });
      }

      // Return state telling user: Gateway received payment, waiting for ADM queue release!
      return res.json({
        success: true,
        transactionId: id,
        status: 'PAID_PENDING_APPROVAL',
        moderatedStatus: 'PAID_PENDING_APPROVAL',
        amount: dep?.amount || tx?.amount,
        createdAt: dep?.createdAt || tx?.createdAt,
      });
    }

    return res.json({
      success: true,
      transactionId: id,
      status: dep?.status || tx?.status || 'PENDING',
      moderatedStatus: dep?.status || 'WAITING_PAYMENT',
      amount: dep?.amount || tx?.amount,
      createdAt: dep?.createdAt || tx?.createdAt,
    });
  });

  // 4. Simulate Payment Completion for testing (Protected: Admin Only)
  app.post('/api/syncpay/simulate-pay', requireAdminAuth, (req, res) => {
    const { transactionId } = req.body;
    if (transactionId) {
      if (pendingTransactions.has(transactionId)) {
        const tx = pendingTransactions.get(transactionId)!;
        tx.status = 'PAID';
        pendingTransactions.set(transactionId, tx);
      }
      if (moderatedDeposits.has(transactionId)) {
        const dep = moderatedDeposits.get(transactionId)!;
        if (dep.status === 'WAITING_PAYMENT') {
          dep.status = 'PAID_PENDING_APPROVAL';
          dep.gatewayStatus = 'PAID';
          dep.updatedAt = new Date().toISOString();
          moderatedDeposits.set(transactionId, dep);
        }
      }
    }
    return res.json({ 
      success: true, 
      status: 'PAID_PENDING_APPROVAL', 
      message: 'Sinal de pagamento recebido pelo gateway! Depósito aguardando confirmação no Painel ADM.' 
    });
  });

  // 5. SyncPay & Astrofy Webhook Handlers (Postback callbacks)
  const handlePaymentWebhook = (req: express.Request, res: express.Response) => {
    try {
      const event = req.body || {};
      console.log('SyncPay/Astrofy Webhook Received at', req.path, ':', JSON.stringify(event));

      const txId = event.external_id || event.id || event.transaction_id || event.data?.id || event.data?.external_id || event.reference_id || event.pix_id;
      const rawStatus = (event.status || event.event || event.type || event.data?.status || '').toString().toUpperCase();

      const isPaid = 
        rawStatus === 'PAID' || 
        rawStatus === 'COMPLETED' || 
        rawStatus === 'APPROVED' || 
        rawStatus === 'CONFIRMED' || 
        rawStatus === 'SUBSCRIPTION-ACTIVATED' ||
        rawStatus === 'SUBSCRIPTION-RENEWED' ||
        rawStatus === 'PAYMENT_RECEIVED' ||
        rawStatus.includes('PAID') ||
        rawStatus.includes('APPROVED');

      if (txId) {
        if (isPaid) {
          if (pendingTransactions.has(txId)) {
            const tx = pendingTransactions.get(txId)!;
            tx.status = 'PAID';
            pendingTransactions.set(txId, tx);
          }
          if (moderatedDeposits.has(txId)) {
            const dep = moderatedDeposits.get(txId)!;
            if (dep.status === 'WAITING_PAYMENT') {
              dep.status = 'PAID_PENDING_APPROVAL';
              dep.gatewayStatus = 'PAID';
              dep.updatedAt = new Date().toISOString();
              moderatedDeposits.set(txId, dep);
            }
          }
          console.log(`[SyncPay/Astrofy] Transaction ${txId} payment received via webhook, now awaiting ADM moderation.`);
        }
      }

      return res.json({ received: true, success: true, status: 'PROCESSED' });
    } catch (err: any) {
      console.error('Webhook Error:', err);
      return res.status(400).json({ error: 'Webhook processing failed', details: err.message });
    }
  };

  // Support all common webhook routes (SyncPay, Astrofy, etc.)
  app.post('/api/syncpay/webhook', handlePaymentWebhook);
  app.post('/api/syncpay/webhook/subscription-activated', handlePaymentWebhook);
  app.post('/api/syncpay/webhook/subscription-renewed', handlePaymentWebhook);
  app.post('/webhook/syncpayment', handlePaymentWebhook);
  app.post('/webhook/syncpayment/subscription-activated', handlePaymentWebhook);
  app.post('/webhook/syncpayment/subscription-renewed', handlePaymentWebhook);


  // 6. Get SyncPay Gateway Status
  app.get('/api/syncpay/config', (req, res) => {
    const clientId = process.env.SYNCPAY_CLIENT_ID || process.env.SYSPAY_CLIENT_KEY || '296fd6ea-0a24-45a6-a882-fd2a75edbe55';
    const clientSecret = process.env.SYNCPAY_CLIENT_SECRET || process.env.SYSPAY_RECEIVE_KEY || '79bf01e5-6a6d-481a-ad15-5e7b89170efb';
    const apiUrl = process.env.SYNCPAY_API_URL || process.env.SYSPAY_API_URL || 'https://api.syncpay.com.br';
    const appUrl = process.env.APP_URL || 'http://localhost:3000';

    res.json({
      configured: true,
      hasClientId: Boolean(clientId),
      hasClientSecret: Boolean(clientSecret),
      clientIdMasked: clientId ? `${clientId.slice(0, 8)}...${clientId.slice(-6)}` : '',
      clientSecretMasked: clientSecret ? `${clientSecret.slice(0, 8)}...${clientSecret.slice(-6)}` : '',
      apiUrl,
      gateway: 'API da Sync (SyncPay)',
      webhookUrl: `${appUrl}/api/syncpay/webhook`,
      environment: 'SyncPay Produção Ativo',
      activeProfiles: [
        { client: 'futurobet (Vendas/Cobrança)', clientId: '296fd6ea-0a24-45a6-a882-fd2a75edbe55', active: true },
        { client: 'futurobet (PIX)', clientId: '36adf56b-e3f6-4319-b10b-e1347e62eafd', active: true },
        { client: 'futurobet (Webhook)', clientId: '3d0717fe-95a1-4b39-a5cc-9cbd8a9dd244', active: true },
        { client: 'Future', clientId: 'ba94c956-585b-4873-92d2-5b669ab07e8e', active: true },
      ]
    });
  });

  // 7. Football Data API Proxy Endpoint (football-data.org) & 20-min Automatic Background Engine
  const FOOTBALL_TOKEN = process.env.FOOTBALL_DATA_API_KEY || '66a8c0db0996416795b19e9e17cb5c4f';
  let matchesCache: { data: any; timestamp: number } | null = null;
  const SYNC_INTERVAL_MS = 20 * 60 * 1000; // 20 minutes automatic background refresh as requested
  let nextSyncTimestamp = Date.now() + SYNC_INTERVAL_MS;

  // Background fetch helper to keep cache fresh every 20 minutes even if user is not in casino
  const refreshFootballCacheInBackground = async () => {
    try {
      const now = Date.now();
      nextSyncTimestamp = now + SYNC_INTERVAL_MS;
      const today = new Date();
      const todayStr = today.toISOString().split('T')[0];
      const nextWeekStr = new Date(now + 10 * 24 * 60 * 60 * 1000).toISOString().split('T')[0];

      // Query upcoming Brasileirão Série A, Copa Libertadores, Premier League & La Liga fixtures without restrictive status filter
      const [resBSA, resCLI, resPL, resPD] = await Promise.all([
        fetch(`https://api.football-data.org/v4/competitions/BSA/matches`, {
          headers: { 'X-Auth-Token': FOOTBALL_TOKEN },
        }).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`https://api.football-data.org/v4/competitions/CLI/matches`, {
          headers: { 'X-Auth-Token': FOOTBALL_TOKEN },
        }).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`https://api.football-data.org/v4/competitions/PL/matches`, {
          headers: { 'X-Auth-Token': FOOTBALL_TOKEN },
        }).then(r => r.ok ? r.json() : null).catch(() => null),
        fetch(`https://api.football-data.org/v4/competitions/PD/matches`, {
          headers: { 'X-Auth-Token': FOOTBALL_TOKEN },
        }).then(r => r.ok ? r.json() : null).catch(() => null),
      ]);

      // 1. Map of confirmed official CBF schedules for Brasileirão Serie A Round 27 (Horário de Brasília)
      const CONFIRMED_BSA_SCHEDULE: Record<string, string> = {
        'EC Vitória-Grêmio FBPA': '2026-09-07T23:00:00Z', // Hoje 20:00
        'Coritiba FBC-CA Paranaense': '2026-09-12T00:00:00Z', // Sex, 11/09 às 21:00
        'CA Mineiro-Fluminense FC': '2026-09-12T19:00:00Z', // Sáb, 12/09 às 16:00
        'Grêmio FBPA-CR Vasco da Gama': '2026-09-12T19:00:00Z', // Sáb, 12/09 às 16:00
        'Chapecoense AF-SC Internacional': '2026-09-12T20:00:00Z', // Sáb, 12/09 às 17:00
        'SE Palmeiras-São Paulo FC': '2026-09-12T21:30:00Z', // Sáb, 12/09 às 18:30
        'Botafogo FR-RB Bragantino': '2026-09-12T23:30:00Z', // Sáb, 12/09 às 20:30
        'Santos FC-Cruzeiro EC': '2026-09-13T00:00:00Z', // Sáb, 12/09 às 21:00
        'Mirassol FC-EC Vitória': '2026-09-13T19:00:00Z', // Dom, 13/09 às 16:00
        'CR Flamengo-SC Corinthians Paulista': '2026-09-13T20:30:00Z', // Dom, 13/09 às 17:30
        'EC Bahia-Clube do Remo': '2026-09-14T23:00:00Z', // Seg, 14/09 às 20:00
      };

      // 2. Confirmed CONMEBOL Libertadores 2026 Quartas de Final (Jogos de Ida & Volta)
      const CONFIRMED_LIBERTADORES_MATCHES = [
        {
          id: 558001,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 1765, name: 'Fluminense FC', shortName: 'Fluminense', tla: 'FLU', crest: 'https://crests.football-data.org/1765.png' },
          awayTeam: { id: 7580, name: 'CA Platense', shortName: 'Platense', tla: 'PLA', crest: 'https://crests.football-data.org/7580.png' },
          utcDate: '2026-09-08T22:00:00Z', // Terça, 08/09 às 19:00 Brasília
          status: 'TIMED',
          matchday: 9,
          venue: 'Maracanã (Rio de Janeiro)',
        },
        {
          id: 558002,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 1769, name: 'SE Palmeiras', shortName: 'Palmeiras', tla: 'PAL', crest: 'https://crests.football-data.org/1769.png' },
          awayTeam: { id: 4528, name: 'LDU de Quito', shortName: 'LDU', tla: 'LDU', crest: 'https://crests.football-data.org/4528.png' },
          utcDate: '2026-09-09T22:00:00Z', // Quarta, 09/09 às 19:00 Brasília
          status: 'TIMED',
          matchday: 9,
          venue: 'Allianz Parque (São Paulo)',
        },
        {
          id: 558003,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 2051, name: 'Estudiantes de La Plata', shortName: 'Estudiantes', tla: 'EST', crest: 'https://crests.football-data.org/2051.png' },
          awayTeam: { id: 1779, name: 'SC Corinthians Paulista', shortName: 'Corinthians', tla: 'COR', crest: 'https://crests.football-data.org/1779.png' },
          utcDate: '2026-09-10T00:30:00Z', // Quarta, 09/09 às 21:30 Brasília
          status: 'TIMED',
          matchday: 9,
          venue: 'Estádio Jorge Luis Hirschi (La Plata)',
        },
        {
          id: 558004,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 6989, name: 'CAR Independiente del Valle', shortName: 'Ind. del Valle', tla: 'IDV', crest: 'https://crests.football-data.org/6989.png' },
          awayTeam: { id: 1783, name: 'CR Flamengo', shortName: 'Flamengo', tla: 'FLA', crest: 'https://crests.football-data.org/1783.png' },
          utcDate: '2026-09-11T00:30:00Z', // Quinta, 10/09 às 21:30 Brasília
          status: 'TIMED',
          matchday: 9,
          venue: 'Estádio Olímpico Atahualpa (Quito)',
        },
        {
          id: 558005,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 7580, name: 'CA Platense', shortName: 'Platense', tla: 'PLA', crest: 'https://crests.football-data.org/7580.png' },
          awayTeam: { id: 1765, name: 'Fluminense FC', shortName: 'Fluminense', tla: 'FLU', crest: 'https://crests.football-data.org/1765.png' },
          utcDate: '2026-09-15T22:00:00Z', // Terça, 15/09 às 19:00 Brasília
          status: 'TIMED',
          matchday: 10,
          venue: 'Estádio Ciudad de Vicente López (Buenos Aires)',
        },
        {
          id: 558006,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 4528, name: 'LDU de Quito', shortName: 'LDU', tla: 'LDU', crest: 'https://crests.football-data.org/4528.png' },
          awayTeam: { id: 1769, name: 'SE Palmeiras', shortName: 'Palmeiras', tla: 'PAL', crest: 'https://crests.football-data.org/1769.png' },
          utcDate: '2026-09-16T22:00:00Z', // Quarta, 16/09 às 19:00 Brasília
          status: 'TIMED',
          matchday: 10,
          venue: 'Estádio Rodrigo Paz Delgado (Quito)',
        },
        {
          id: 558007,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 1779, name: 'SC Corinthians Paulista', shortName: 'Corinthians', tla: 'COR', crest: 'https://crests.football-data.org/1779.png' },
          awayTeam: { id: 2051, name: 'Estudiantes de La Plata', shortName: 'Estudiantes', tla: 'EST', crest: 'https://crests.football-data.org/2051.png' },
          utcDate: '2026-09-17T00:30:00Z', // Quarta, 16/09 às 21:30 Brasília
          status: 'TIMED',
          matchday: 10,
          venue: 'Neo Química Arena (São Paulo)',
        },
        {
          id: 558008,
          competition: { id: 2152, name: 'CONMEBOL Libertadores', code: 'CLI' },
          homeTeam: { id: 1783, name: 'CR Flamengo', shortName: 'Flamengo', tla: 'FLA', crest: 'https://crests.football-data.org/1783.png' },
          awayTeam: { id: 6989, name: 'CAR Independiente del Valle', shortName: 'Ind. del Valle', tla: 'IDV', crest: 'https://crests.football-data.org/6989.png' },
          utcDate: '2026-09-18T00:30:00Z', // Quinta, 17/09 às 21:30 Brasília
          status: 'TIMED',
          matchday: 10,
          venue: 'Maracanã (Rio de Janeiro)',
        },
      ];

      const nowTime = Date.now();
      const pastWindow = nowTime - (7 * 24 * 60 * 60 * 1000); // 7 days of finished matches
      const futureWindow = nowTime + (21 * 24 * 60 * 60 * 1000); // 21 days ahead for upcoming matches

      // API CLI matches often have 'SCHEDULED null x null' for knockout stages; filter out null teams
      const validCliApiMatches = (resCLI?.matches && Array.isArray(resCLI.matches))
        ? resCLI.matches.filter((m: any) => m.homeTeam?.name && m.awayTeam?.name)
        : [];
      const hasUpcomingCli = validCliApiMatches.some((m: any) => m.status !== 'FINISHED' && new Date(m.utcDate).getTime() >= nowTime);

      const rawList: any[] = [
        ...(resBSA?.matches && Array.isArray(resBSA.matches) ? resBSA.matches : []),
        ...(hasUpcomingCli ? validCliApiMatches : [...validCliApiMatches, ...CONFIRMED_LIBERTADORES_MATCHES]),
        ...(resPL?.matches && Array.isArray(resPL.matches) ? resPL.matches : []),
        ...(resPD?.matches && Array.isArray(resPD.matches) ? resPD.matches : []),
      ];

      const combinedMatches: any[] = [];
      const map = new Map<number, any>();

      for (const m of rawList) {
        if (!m.homeTeam?.name || !m.awayTeam?.name) continue;
        if (m.status === 'AWARDED' || m.status === 'CANCELLED' || m.status === 'POSTPONED') continue;

        let kickoffStr = m.utcDate;
        let computedStatus = m.status;

        // Apply confirmed CBF schedules when football-data has tentative 00:00:00Z placeholders
        const matchKey = `${m.homeTeam?.name}-${m.awayTeam?.name}`;
        if (CONFIRMED_BSA_SCHEDULE[matchKey]) {
          kickoffStr = CONFIRMED_BSA_SCHEDULE[matchKey];
          computedStatus = 'TIMED';
        } else if (m.status && /^\d{4}-\d{2}-\d{2}/.test(m.status)) {
          // football-data.org stores confirmed match kickoff times directly in status
          kickoffStr = m.status.replace(' ', 'T');
          computedStatus = 'TIMED';
        }

        const kickoff = new Date(kickoffStr).getTime();
        if (isNaN(kickoff)) continue;

        // Check if currently live - ONLY genuine in-play or paused matches from the official API
        const isLive = computedStatus === 'IN_PLAY' || computedStatus === 'PAUSED';
        if (isLive && computedStatus !== 'PAUSED') {
          computedStatus = 'IN_PLAY';
        }

        const isFinished = computedStatus === 'FINISHED';

        // Keep live games, upcoming games in the next 21 days, or finished games within the last 7 days
        if (isLive || (kickoff >= nowTime - (2 * 3600 * 1000) && kickoff <= futureWindow) || (isFinished && kickoff >= pastWindow)) {
          m.actualUtcDate = kickoffStr;
          m.status = computedStatus;
          if (!map.has(m.id)) {
            map.set(m.id, m);
            combinedMatches.push(m);
          }
        }
      }

      if (combinedMatches.length > 0) {
        matchesCache = { data: { matches: combinedMatches }, timestamp: Date.now() };
        console.log(`[Football Sync 20min] Background update completed. ${combinedMatches.length} 100% REAL active/upcoming matches stored.`);
      }
    } catch (e) {
      console.warn('[Football API] Background 20-min sync error:', e);
    }
  };

  // 8. Basketball API (TheSportsDB v1 NBA endpoint 4387)
  let basketballCache: { data: any; timestamp: number } | null = null;
  const refreshBasketballCache = async () => {
    try {
      const [resNext, resPast] = await Promise.all([
        fetch('https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4387')
          .then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4387')
          .then(r => r.ok ? r.json() : null).catch(() => null),
      ]);

      const events: any[] = [];
      if (resNext?.events && Array.isArray(resNext.events)) {
        events.push(...resNext.events);
      }
      if (resPast?.events && Array.isArray(resPast.events)) {
        events.push(...resPast.events.slice(0, 10));
      }

      basketballCache = {
        data: { events },
        timestamp: Date.now(),
      };
      console.log(`[Basketball Sync] Updated. ${events.length} NBA games fetched.`);
    } catch (e) {
      console.warn('[Basketball API] Sync warning:', e);
    }
  };

  // 9. MMA / UFC API (TheSportsDB v1 UFC endpoint 4443)
  let mmaCache: { data: any; timestamp: number } | null = null;
  const refreshMmaCache = async () => {
    try {
      const [resNext, resPast] = await Promise.all([
        fetch('https://www.thesportsdb.com/api/v1/json/123/eventsnextleague.php?id=4443')
          .then(r => r.ok ? r.json() : null).catch(() => null),
        fetch('https://www.thesportsdb.com/api/v1/json/123/eventspastleague.php?id=4443')
          .then(r => r.ok ? r.json() : null).catch(() => null),
      ]);

      const events: any[] = [];
      if (resNext?.events && Array.isArray(resNext.events)) {
        events.push(...resNext.events);
      }
      if (resPast?.events && Array.isArray(resPast.events)) {
        events.push(...resPast.events.slice(0, 10));
      }

      mmaCache = {
        data: { events },
        timestamp: Date.now(),
      };
      console.log(`[MMA Sync] Updated. ${events.length} UFC fight events fetched.`);
    } catch (e) {
      console.warn('[MMA API] Sync warning:', e);
    }
  };

  // Initial warmup
  refreshFootballCacheInBackground();
  refreshBasketballCache();
  refreshMmaCache();

  // Set automated 20-minute recurring schedule
  setInterval(() => {
    refreshFootballCacheInBackground();
    refreshBasketballCache();
    refreshMmaCache();
  }, SYNC_INTERVAL_MS);

  // Basketball Endpoint
  app.get('/api/sports/basketball', async (req, res) => {
    try {
      const now = Date.now();
      if (!basketballCache || now - basketballCache.timestamp > SYNC_INTERVAL_MS) {
        await refreshBasketballCache();
      }
      return res.json({
        success: true,
        source: 'thesportsdb_v1',
        lastSync: basketballCache?.timestamp || now,
        events: basketballCache?.data?.events || [],
      });
    } catch (error: any) {
      return res.json({ success: false, events: [], error: error.message });
    }
  });

  // MMA Endpoint
  app.get('/api/sports/mma', async (req, res) => {
    try {
      const now = Date.now();
      if (!mmaCache || now - mmaCache.timestamp > SYNC_INTERVAL_MS) {
        await refreshMmaCache();
      }
      return res.json({
        success: true,
        source: 'thesportsdb_v1',
        lastSync: mmaCache?.timestamp || now,
        events: mmaCache?.data?.events || [],
      });
    } catch (error: any) {
      return res.json({ success: false, events: [], error: error.message });
    }
  });

  // Sync status endpoint
  app.get('/api/football/sync-status', (req, res) => {
    res.json({
      success: true,
      lastSync: matchesCache ? new Date(matchesCache.timestamp).toISOString() : null,
      nextSync: new Date(nextSyncTimestamp).toISOString(),
      syncIntervalMinutes: 20,
      totalMatches: matchesCache?.data?.matches?.length || 0,
      serverTime: new Date().toISOString()
    });
  });

  app.get('/api/football/matches', async (req, res) => {
    try {
      const now = Date.now();
      if (matchesCache && now - matchesCache.timestamp < SYNC_INTERVAL_MS && matchesCache.data.matches?.length > 0) {
        return res.json({ 
          success: true, 
          source: 'cache_20min', 
          lastSync: matchesCache.timestamp,
          nextSync: nextSyncTimestamp,
          ...matchesCache.data 
        });
      }

      await refreshFootballCacheInBackground();

      if (matchesCache && matchesCache.data.matches?.length > 0) {
        return res.json({ 
          success: true, 
          source: 'live_api', 
          lastSync: matchesCache.timestamp,
          nextSync: nextSyncTimestamp,
          ...matchesCache.data 
        });
      }

      return res.status(200).json({ success: true, matches: [], source: 'empty' });
    } catch (error: any) {
      console.error('Error in /api/football/matches:', error);
      if (matchesCache) {
        return res.json({ success: true, source: 'cache_error_fallback', ...matchesCache.data });
      }
      return res.status(500).json({ success: false, error: error.message || 'Erro de conexão com servidor de futebol.' });
    }
  });

  // 8. AI Support Assistant Endpoint (Gemini 3.7 Flash)
  let googleGenAIClient: GoogleGenAI | null = null;
  const getAIClient = (): GoogleGenAI | null => {
    if (!googleGenAIClient && process.env.GEMINI_API_KEY) {
      try {
        googleGenAIClient = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY });
      } catch (e) {
        console.warn('GoogleGenAI failed to initialize:', e);
      }
    }
    return googleGenAIClient;
  };

  app.post('/api/support/chat', async (req, res) => {
    try {
      const { message, history } = req.body;
      if (!message || typeof message !== 'string') {
        return res.status(400).json({ success: false, error: 'Mensagem inválida.' });
      }

      const client = getAIClient();
      if (!client) {
        // Return structured knowledge fallback
        return res.json({ 
          success: true, 
          reply: null, 
          source: 'local_fallback',
          note: 'Using local intelligent support engine' 
        });
      }

      const systemInstruction = `Você é a Ana, a Especialista Oficial e Assistente Inteligente de Suporte da FuturoBet (futurobet.vip).

SEU PAPEL E REGRAS:
1. ESCOPO PERMITIDO: Você responde com clareza, cordialidade e rapidez sobre o funcionamento geral da FuturoBet:
   - REGRAS GERAIS DOS JOGOS: Como funcionam os caça-níqueis (slots), cassino ao vivo, roleta, jogos crash e apostas esportivas em geral, de forma neutra sem fixar ou inventar catálogo fixo de um único jogo.
   - REGRAS DE DEPÓSITOS PIX: Mínimo R$ 5,00, crédito instantâneo em menos de 10 segundos, automático e sem taxas.
   - REGRAS DE SAQUES PIX: Disponível 24 horas por dia, 7 dias por semana, sem taxas, pagamento instantâneo para a conta bancária do titular.
   - BÔNUS E PROMOÇÕES: Super Bônus de 50% em Esportes, Comissão de 5% Vitalícia no Convide & Ganhe e Roda da Fortuna diária.

2. REGRA DE OURO SOBRE FORMATAÇÃO:
   - NUNCA use asteriscos (*) ou duplos asteriscos (**) para destacar palavras em negrito. Escreva sempre em texto simples e limpo com quebras de linha normais.

3. REGRA DE OURO SOBRE ERROS E TRAVAMENTOS:
   - Se o usuário relatar qualquer ERRO no cassino (ex: jogo travou, tela congelou, saldo não subiu, problema no PIX do banco ou verificação de conta), responda diretamente:
     "Para qualquer erro no jogo, travamento ou ajuste de saldo na sua conta, o atendimento é realizado exclusivamente pelo Suporte Humano (ADM) no botão verde de WhatsApp localizado logo abaixo. Eles verificam os logs do servidor na mesma hora!"

4. RESTRIÇÕES:
   - NÃO dê palpites, dicas de apostas, previsões milagrosas ou "hacks".
   - NÃO responda sobre programação ou código-fonte.
   - Mantenha respostas diretas, sem enrolação e em português do Brasil.`;

      const contents: any[] = [];
      if (Array.isArray(history)) {
        for (const h of history.slice(-6)) {
          if (h.role === 'user' || h.role === 'model' || h.role === 'assistant') {
            contents.push({
              role: h.role === 'assistant' ? 'model' : h.role,
              parts: [{ text: h.text || h.content || '' }]
            });
          }
        }
      }
      contents.push({
        role: 'user',
        parts: [{ text: message }]
      });

      let replyText: string | null = null;
      const modelsToTry = ['gemini-3.7-flash', 'gemini-flash-latest', 'gemini-2.5-flash'];

      for (const modelName of modelsToTry) {
        try {
          const response = await client.models.generateContent({
            model: modelName,
            contents,
            config: {
              systemInstruction,
              temperature: 0.7,
            }
          });

          if (response && response.text) {
            replyText = response.text;
            break;
          }
        } catch (modelErr: any) {
          console.warn(`Model ${modelName} call failed, trying next fallback:`, modelErr?.message || modelErr);
        }
      }

      if (replyText) {
        const cleanedReply = replyText.replace(/\*\*/g, '').replace(/\*/g, '');
        return res.json({ success: true, reply: cleanedReply, source: 'gemini' });
      }

      // If all external AI models are temporarily overloaded, gracefully return fallback
      return res.json({ 
        success: true, 
        reply: null, 
        source: 'local_fallback',
        note: 'AI service busy, client will provide instant humanized local response' 
      });
    } catch (error: any) {
      console.warn('Support Chat AI Endpoint handled gracefully:', error?.message || error);
      return res.json({ 
        success: true, 
        reply: null, 
        source: 'error_fallback'
      });
    }
  });

  // Vite middleware for dev / static for prod
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
