import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import { isPage, type Page } from '@/config/pages';
import type { SettingsSection } from '@/config/settingsSections';
import { useDictation } from '@/composables/useDictation';
import { DEMO_MODE } from '@/demo/flag';
import type {
  DeliveryItem,
  DeliveryProviders,
  StandaloneDelivery,
  Order,
  OrderInput,
  OrderStatus,
} from '@/types/orders';
import type { HomeOverview, ResultsPayload, ResultsPeriod } from '@/types/analytics';
import type { OrderKnowledgeSuggestion } from '@/constants/orderKnowledgeTopics';
import {
  attendantDayNames,
  orderedAttendantDays,
  emptyAttendantSchedule,
  normalizeAttendantSchedule,
  validateAttendantSchedule,
  type AttendantDay,
} from '@/composables/attendantSchedule';

export function useAppController() {
  type Chat = {
    chatId: string;
    simulation?: boolean;
    name?: string;
    pushname?: string;
    picture?: string | null;
    lastMessage?: { body?: string; timestamp?: number };
    conversation: {
      state: string;
      handoffReason?: string;
      assignedTo?: string;
      order?: {
        _id: string;
        status: OrderStatus;
        summary: string;
        createdAt: string;
      } | null;
    };
  };

  type Msg = {
    action?: string;
    reason?: string;
    id?: string;
    body?: string;
    fromMe?: boolean;
    timestamp?: number;
    type?: string;
    hasMedia?: boolean;
    media?: { mimetype?: string };
  };

  type KnowledgeEvidence = {
    chatId: string;
    name: string;
    question: string;
    answer: string;
    questionMessageId?: string;
    answerMessageId?: string;
  };

  type TopicSuggestion = {
    title: string;
    category: string;
    alternativeQuestions: string[];
    keywords: string[];
    answer: string;
    occurrences: number;
    source: KnowledgeEvidence;
    evidence?: KnowledgeEvidence[];
  };

  type KnowledgeRunStatus = 'queued' | 'running' | 'completed' | 'failed';

  type KnowledgeRun = {
    id: string;
    status: KnowledgeRunStatus;
    from: string;
    to: string;
    stats: {
      totalChats: number;
      eligibleChats: number;
      scannedChats: number;
      analyzedChats: number;
      failedChats: number;
      batches: number;
      candidates: number;
      truncated: boolean;
      partial: boolean;
    };
    progress: { phase: string; processed: number; total: number };
    suggestions: TopicSuggestion[];
    error: string;
    createdAt: string | null;
    startedAt: string | null;
    finishedAt: string | null;
  };

  type Category = { _id: string; name: string; enabled?: boolean };

  type SettingsMessageField =
    | 'unavailableMessage'
    | 'handoffMessage'
    | 'assumeMessage'
    | 'closeMessage'
    | 'inactivityWarningMessage'
    | 'inactivityClosingMessage';

  const humanMessageFields: { key: SettingsMessageField; label: string; help: string }[] = [
    {
      key: 'handoffMessage',
      label: 'Mensagem de encaminhamento',
      help: 'Enviada ao cliente quando a conversa passa a aguardar um atendente.',
    },
    {
      key: 'assumeMessage',
      label: 'Mensagem ao assumir',
      help: 'Enviada quando um atendente assume a conversa.',
    },
    {
      key: 'closeMessage',
      label: 'Mensagem ao encerrar',
      help: 'Enviada quando o atendimento humano é encerrado.',
    },
    {
      key: 'inactivityWarningMessage',
      label: 'Aviso de inatividade',
      help: 'Enviado após o prazo de inatividade sem resposta do cliente.',
    },
    {
      key: 'inactivityClosingMessage',
      label: 'Encerramento por inatividade',
      help: 'Enviado se o cliente continuar sem responder após o aviso.',
    },
  ];

  const generatingMessage = ref<SettingsMessageField | null>(null),
    messageGenerationErrors = ref<Partial<Record<SettingsMessageField, string>>>({});

  const improvingFooter = ref(false),
    footerImprovementError = ref('');

  const testingOpenrouter = ref(false);

  const scheduleComposerOpen = ref(false),
    schedulePrompt = ref(''),
    generatingSchedule = ref(false),
    scheduleError = ref('');

  function pageFromHash(): Page {
    const value = window.location.hash.slice(1);
    return isPage(value) ? value : 'home';
  }

  function installedPwa() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true
    );
  }

  function openingInstalledPwa() {
    const navigation = performance.getEntriesByType('navigation')[0] as
      PerformanceNavigationTiming | undefined;
    return installedPwa() && navigation?.type === 'navigate';
  }

  function showHomeOnEntry() {
    page.value = 'home';
    window.history.replaceState(
      null,
      '',
      `${window.location.pathname}${window.location.search}#home`,
    );
  }

  const authHintKey = 'atendia.hasSession';
  const navCacheKey = 'atendia.navFeatures';

  function readNavCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(navCacheKey) || '{}');
      return {
        orders: raw.orders === true,
        deliveries: raw.deliveries === true,
        payments: raw.payments === true,
      };
    } catch {
      return { orders: false, deliveries: false, payments: false };
    }
  }

  const cachedNav = readNavCache();
  const navOrdersEnabled = ref(cachedNav.orders);
  const navDeliveryEnabled = ref(cachedNav.deliveries);
  const navPaymentsEnabled = ref(cachedNav.payments);

  function syncNavCache(data: any) {
    navOrdersEnabled.value = !!data?.ordersEnabled;
    navDeliveryEnabled.value = !!data?.deliveryQuoteEnabled;
    navPaymentsEnabled.value = !!data?.mercadoPagoEnabled;
    try {
      localStorage.setItem(
        navCacheKey,
        JSON.stringify({
          orders: navOrdersEnabled.value,
          deliveries: navDeliveryEnabled.value,
          payments: navPaymentsEnabled.value,
        }),
      );
    } catch {}
  }

  const composerInput = ref<HTMLTextAreaElement | null>(null);

  const viewportHeight = ref(0),
    viewportOffsetTop = ref(0);

  type ThemeMode = 'system' | 'light' | 'dark';

  const themeMode = ref<ThemeMode>('system'),
    resolvedTheme = ref<'light' | 'dark'>('light');

  const themeMedia = window.matchMedia('(prefers-color-scheme: dark)');

  function applyTheme() {
    const dark = themeMode.value === 'dark' || (themeMode.value === 'system' && themeMedia.matches);
    resolvedTheme.value = dark ? 'dark' : 'light';
    document.documentElement.dataset.theme = resolvedTheme.value;
    document.documentElement.dataset.themeMode = themeMode.value;
  }

  function setThemeMode(mode: ThemeMode) {
    themeMode.value = mode;
    try {
      localStorage.setItem('atendia-theme', mode);
    } catch {}
    applyTheme();
  }

  function onSystemThemeChange() {
    if (themeMode.value === 'system') applyTheme();
  }

  try {
    const storedTheme = localStorage.getItem('atendia-theme');
    if (storedTheme === 'light' || storedTheme === 'dark' || storedTheme === 'system')
      themeMode.value = storedTheme;
  } catch {}
  applyTheme();

  function syncViewportHeight() {
    viewportHeight.value = Math.round(window.visualViewport?.height ?? window.innerHeight);
    viewportOffsetTop.value = Math.round(window.visualViewport?.offsetTop ?? 0);
  }

  const me = ref<any>(null),
    page = ref<Page>(pageFromHash()),
    settingsSection = ref<SettingsSection>('connection'),
    login = ref(''),
    password = ref(''),
    showPassword = ref(false),
    error = ref(''),
    busy = ref(false),
    chats = ref<Chat[]>([]),
    selected = ref<Chat | null>(null),
    messages = ref<Msg[]>([]),
    messagesViewport = ref<HTMLElement | null>(null),
    editor = ref(''),
    search = ref(''),
    filter = ref(''),
    cursor = ref<number | null>(0),
    msgCursor = ref<number | null>(0),
    settings = ref<any>(null),
    accountSaving = ref(false),
    passwordSaving = ref(false),
    session = ref<any>(null),
    lastSessionCheckAt = ref<number | null>(null),
    qr = ref(''),
    pairingMode = ref<'qr' | 'code'>('qr'),
    pairingPhone = ref(''),
    pairingCode = ref(''),
    pairingError = ref(''),
    topics = ref<any[]>([]),
    topicForm = ref<any>(null),
    categoryRows = ref<Category[]>([]),
    knowledgeSearch = ref(''),
    knowledgeCategory = ref(''),
    knowledgeEnabled = ref(''),
    improvingTopicAnswer = ref(false),
    topicAnswerImprovementError = ref(''),
    handoffCount = ref(0),
    draftQuestion = ref(''),
    draftNotes = ref(''),
    draftModalOpen = ref(false),
    draftQuestionInput = ref<HTMLTextAreaElement | null>(null),
    topicTitleInput = ref<HTMLInputElement | null>(null),
    menuOpen = ref(false),
    qrLoading = ref(false),
    qrMessage = ref(''),
    online = ref(navigator.onLine),
    resolvingMessageId = ref('');

  const topicAnswer = computed({
    get: () => String(topicForm.value?.answer || ''),
    set: (value: string) => {
      if (topicForm.value) topicForm.value.answer = value;
    },
  });

  const {
    SpeechRecognitionClass,
    dictationField,
    dictationStopping,
    dictationError,
    cancelDictation,
    toggleDictation,
  } = useDictation(draftQuestion, draftNotes, topicAnswer);

  let ws: WebSocket | undefined;

  let statusTimer: ReturnType<typeof setInterval> | undefined;

  let lastQrAt = 0;

  let searchTimer: ReturnType<typeof setTimeout> | undefined;

  let knowledgeTimer: ReturnType<typeof setTimeout> | undefined;

  let refreshTimer: ReturnType<typeof setTimeout> | undefined;

  let simulationTimer: ReturnType<typeof setTimeout> | undefined;

  let chatsRequest = 0,
    messagesRequest = 0,
    topicsRequest = 0;

  const chatsLoading = ref(false),
    messagesLoading = ref(false),
    topicsLoading = ref(false),
    statusRefreshing = ref(false),
    signingOut = ref(false),
    notificationsSupported = ref(false),
    pushPermission = ref<NotificationPermission>('default'),
    pushServerEnabled = ref(false),
    pushSubscribed = ref(false),
    pushBusy = ref(false),
    pushTesting = ref(false),
    pushError = ref(''),
    notificationSupportReason = ref<'ok' | 'insecure' | 'ios-browser' | 'unsupported'>(
      'unsupported',
    ),
    notifications = ref<any[]>([]),
    unreadNotifications = ref(0),
    notificationsOpen = ref(false),
    notificationsLoading = ref(false);

  const orders = ref<Order[]>([]),
    ordersLoading = ref(false),
    ordersError = ref(''),
    ordersStatus = ref<OrderStatus | ''>(''),
    ordersSearch = ref(''),
    ordersCursor = ref<number | null>(0),
    orderSavingId = ref(''),
    deliveries = ref<DeliveryItem[]>([]),
    deliveriesLoading = ref(false),
    deliveriesError = ref(''),
    deliveriesSearch = ref(''),
    deliveriesStatusFilter = ref('all'),
    deliveryProviders = ref<DeliveryProviders | null>(null),
    standaloneDeliveries = ref<StandaloneDelivery[]>([]),
    standaloneRefreshingId = ref(''),
    homeOverview = ref<HomeOverview | null>(null),
    homeLoading = ref(false),
    homeError = ref(''),
    results = ref<ResultsPayload | null>(null),
    resultsLoading = ref(false),
    resultsError = ref(''),
    resultsPeriod = ref<ResultsPeriod>('7d');

  let ordersRequest = 0,
    ordersSearchTimer: ReturnType<typeof setTimeout> | undefined,
    homeRequest = 0,
    resultsRequest = 0,
    homeRefreshTimer: ReturnType<typeof setTimeout> | undefined;

  function isIosDevice() {
    return (
      /iPad|iPhone|iPod/i.test(navigator.userAgent) ||
      (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)
    );
  }

  function notificationSupport() {
    if (!window.isSecureContext) return 'insecure' as const;
    if (isIosDevice() && !installedPwa()) return 'ios-browser' as const;
    if (
      !('Notification' in window) ||
      !('serviceWorker' in navigator) ||
      !('PushManager' in window)
    )
      return 'unsupported' as const;
    return 'ok' as const;
  }

  type NotificationTarget = {
    chatId: string;
    knowledgeRunId: string;
    page: Page | null;
  };
  let pendingTarget: NotificationTarget | null = null;

  type StateAction = 'takeover' | 'close';

  const stateDialog = ref<{ action: StateAction; chatId: string; name: string } | null>(null);

  type ConfirmOptions = {
    title: string;
    message: string;
    confirmLabel?: string;
    cancelLabel?: string;
    danger?: boolean;
  };

  type ConfirmRequest = ConfirmOptions & { resolve: (confirmed: boolean) => void };

  const confirmDialog = ref<ConfirmRequest | null>(null);

  function askConfirm(options: ConfirmOptions) {
    return new Promise<boolean>((resolve) => {
      confirmDialog.value?.resolve(false);
      confirmDialog.value = {
        confirmLabel: 'Confirmar',
        cancelLabel: 'Cancelar',
        danger: false,
        ...options,
        resolve,
      };
    });
  }

  function answerConfirm(confirmed: boolean) {
    const current = confirmDialog.value;
    if (!current) return;
    confirmDialog.value = null;
    current.resolve(confirmed);
  }

  const localDateOnly = (date: Date) =>
    `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(
      date.getDate(),
    ).padStart(2, '0')}`;
  const localTodayDateOnly = () => localDateOnly(new Date());
  const dateOnlyDaysAgo = (days: number) => {
    const date = new Date();
    date.setDate(date.getDate() - days);
    return localDateOnly(date);
  };

  const conversationModalOpen = ref(false),
    conversationSuggestions = ref<TopicSuggestion[]>([]),
    conversationRun = ref<KnowledgeRun | null>(null),
    conversationRunLoading = ref(false),
    conversationStarting = ref(false),
    conversationError = ref(''),
    conversationFrom = ref(dateOnlyDaysAgo(30)),
    conversationTo = ref(localTodayDateOnly()),
    conversationPeriodPreset = ref<'7' | '30' | '90' | 'all' | 'custom'>('30'),
    selectedSuggestion = ref<TopicSuggestion | null>(null);

  let conversationPollTimer: ReturnType<typeof setInterval> | undefined;
  let conversationRunRequest = 0;

  const validConversationPeriod = computed(() => {
    const from = conversationFrom.value;
    const to = conversationTo.value;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) return false;
    return from >= '2000-01-01' && from <= to && to <= localTodayDateOnly();
  });

  const conversationRunActive = computed(
    () => conversationRun.value?.status === 'queued' || conversationRun.value?.status === 'running',
  );

  const conversationView = computed<'setup' | 'progress' | 'review' | 'failed'>(() => {
    const run = conversationRun.value;
    if (!run) return 'setup';
    if (run.status === 'failed') return 'failed';
    if (run.status === 'completed') return 'review';
    return 'progress';
  });

  type ToastKind = 'error' | 'warning' | 'success' | 'info';

  type Toast = { id: number; kind: ToastKind; message: string };

  const toasts = ref<Toast[]>([]),
    toastTimers = new Map<number, ReturnType<typeof setTimeout>>();

  let nextToastId = 0;

  function dismissToast(id: number) {
    const timer = toastTimers.get(id);
    if (timer) clearTimeout(timer);
    toastTimers.delete(id);
    toasts.value = toasts.value.filter((toast) => toast.id !== id);
  }

  function showToast(kind: ToastKind, message: string) {
    const text = message.trim();
    if (!text) return;
    if (
      kind !== 'error' &&
      toasts.value.length >= 3 &&
      toasts.value.every((toast) => toast.kind === 'error')
    )
      return;
    while (toasts.value.length >= 3)
      dismissToast(toasts.value.find((toast) => toast.kind !== 'error')?.id ?? toasts.value[0].id);
    const id = ++nextToastId;
    toasts.value = [...toasts.value, { id, kind, message: text }];
    if (kind !== 'error') {
      toastTimers.set(
        id,
        setTimeout(() => dismissToast(id), kind === 'success' ? 6000 : 9000),
      );
    }
  }

  function clearToasts() {
    for (const toast of toasts.value) dismissToast(toast.id);
  }

  watch(
    error,
    (message) => {
      if (!message || !me.value) return;
      showToast('error', message);
      error.value = '';
    },
    { flush: 'sync' },
  );

  const categories = computed(() => categoryRows.value.map((category) => category.name));

  const whatsappState = computed(() =>
    !online.value || !session.value || session.value.status === 'UNAVAILABLE'
      ? 'unknown'
      : session.value.status === 'WORKING'
        ? 'connected'
        : [
              'SCAN_QR_CODE',
              'STARTING',
              'PASSKEY_REQUIRED',
              'PASSKEY_CONFIRMATION_REQUIRED',
            ].includes(session.value.status)
          ? 'pending'
          : session.value.status === 'FAILED'
            ? 'failed'
            : 'disconnected',
  );

  const whatsappSidebarLabel = computed(
    () =>
      (
        ({
          connected: 'WhatsApp conectado',
          pending: 'Conectando WhatsApp',
          failed: 'Falha no WhatsApp',
          disconnected: 'WhatsApp desconectado',
          unknown: 'Verificando WhatsApp',
        }) as Record<string, string>
      )[whatsappState.value],
  );

  function formatWhatsappPhone(value: unknown) {
    const number = String(value || '')
      .split('@')[0]
      .trim();
    const digits = number.replace(/\D/g, '');
    if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
      const local = digits.slice(4);
      return `+55 (${digits.slice(2, 4)}) ${local.slice(0, -4)}-${local.slice(-4)}`;
    }
    return /^\d{10,15}$/.test(digits) ? `+${digits}` : number;
  }

  const connectedPhone = computed(() => formatWhatsappPhone(session.value?.connectedNumber));

  function formatPairingPhone(value: string) {
    const digits = value.replace(/\D/g, '').slice(0, 15);
    if (!digits) return '';
    if (!digits.startsWith('55') || digits.length <= 2) return `+${digits}`;
    const area = digits.slice(2, 4),
      local = digits.slice(4),
      prefix = `+55 (${area}${area.length === 2 ? ') ' : ''}`;
    if (!local) return prefix;
    const split = local[0] === '9' ? 5 : 4;
    return (
      prefix + (local.length > split ? `${local.slice(0, split)}-${local.slice(split)}` : local)
    );
  }

  function onPairingPhoneInput(event: Event) {
    const input = event.target as HTMLInputElement,
      raw = input.value;
    const digitsBefore = raw.slice(0, input.selectionStart ?? raw.length).replace(/\D/g, '').length;
    const formatted = formatPairingPhone(raw);
    pairingPhone.value = formatted;
    input.value = formatted;
    let position = 0,
      seen = 0;
    while (position < formatted.length && seen < digitsBefore) {
      if (/\d/.test(formatted[position])) seen++;
      position++;
    }
    input.setSelectionRange(position, position);
  }

  const simulation = ref<{ items: Msg[]; state: 'AI' | 'WAITING_HUMAN' | 'HUMAN' } | null>(null);

  const simulationRole = ref<'customer' | 'attendant'>('customer');

  const simulationImage = ref<File | null>(null),
    simulationImageInput = ref<HTMLInputElement | null>(null);

  function chooseSimulationImage(event: Event) {
    const file = (event.target as HTMLInputElement).files?.[0];
    if (!file) return;
    if (
      !['image/jpeg', 'image/png', 'image/webp', 'image/gif'].includes(file.type) ||
      file.size > 5 * 1024 * 1024
    ) {
      error.value = 'Selecione uma imagem JPG, PNG, WebP ou GIF de até 5 MB.';
      simulationImageInput.value!.value = '';
      return;
    }
    simulationImage.value = file;
    error.value = '';
  }

  function imageDataUrl(file: File) {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = () => reject(new Error('Não foi possível ler a imagem.'));
      reader.readAsDataURL(file);
    });
  }

  function clearSimulationImage() {
    simulationImage.value = null;
    if (simulationImageInput.value) simulationImageInput.value.value = '';
  }

  const simulationNeedsRetry = computed(
    () => simulation.value?.state === 'AI' && simulation.value.items.at(-1)?.action === 'customer',
  );

  const visibleChats = computed(() => {
    const show =
      settings.value?.simulationEnabled &&
      (!search.value || 'simulação'.includes(search.value.toLocaleLowerCase().trim())) &&
      (!filter.value || filter.value === simulation.value?.state);
    if (!show) return chats.value;
    const last = simulation.value?.items.at(-1);
    const fake: Chat = {
      chatId: '__simulation__',
      simulation: true,
      name: 'Simulação',
      lastMessage: last ? { body: last.body, timestamp: last.timestamp } : undefined,
      conversation: { state: simulation.value?.state || 'AI' },
    };
    return [fake, ...chats.value];
  });

  async function loadSimulation() {
    simulation.value = settings.value?.simulationEnabled ? await api('/simulation') : null;
    if (selected.value?.simulation && !settings.value?.simulationEnabled) selected.value = null;
  }

  async function refreshSimulation() {
    if (!settings.value?.simulationEnabled) return;
    await loadSimulation();
    if (!selected.value?.simulation || !simulation.value) return;
    selected.value = {
      ...selected.value,
      conversation: { ...selected.value.conversation, state: simulation.value.state },
    };
    messages.value = simulation.value.items;
    msgCursor.value = null;
  }

  function rateLimitMessage(response: Response) {
    const retryAfter = Number(
      response.headers.get('retry-after') || response.headers.get('x-ratelimit-reset') || 0,
    );
    if (!Number.isFinite(retryAfter) || retryAfter <= 0)
      return 'Muitas solicitações. Aguarde alguns instantes e tente novamente.';
    const seconds = Math.max(1, Math.round(retryAfter));
    const wait =
      seconds >= 90
        ? `${Math.ceil(seconds / 60)} minutos`
        : `${seconds} ${seconds === 1 ? 'segundo' : 'segundos'}`;
    return `Muitas solicitações. Tente novamente em ${wait}.`;
  }

  async function api(path: string, options: RequestInit = {}) {
    const request = () =>
      fetch('/api' + path, {
        credentials: 'include',
        headers: {
          ...(options.body ? { 'Content-Type': 'application/json' } : {}),
          ...(options.headers || {}),
        },
        ...options,
      });
    let r = await request();
    if (r.status === 429 && (!options.method || options.method === 'GET')) {
      await new Promise((resolve) => setTimeout(resolve, 1800));
      r = await request();
    }
    if (!r.ok) {
      const body = await r.json().catch(() => ({}));
      if (r.status === 429) throw new Error(rateLimitMessage(r));
      throw new Error(body.error || `Erro ${r.status}`);
    }
    return r.headers.get('content-type')?.includes('application/json') ? r.json() : r;
  }

  function urlBase64ToUint8Array(value: string) {
    const padding = '='.repeat((4 - (value.length % 4)) % 4);
    const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
    const raw = atob(base64);
    const bytes = new Uint8Array(raw.length);
    for (let index = 0; index < raw.length; index++) bytes[index] = raw.charCodeAt(index);
    return bytes;
  }

  async function activeRegistration() {
    if (!('serviceWorker' in navigator)) return null;
    const registration = await navigator.serviceWorker.getRegistration();
    if (registration) return registration;
    if (import.meta.env.DEV) return null;
    return Promise.race([
      navigator.serviceWorker.ready,
      new Promise<null>((resolve) => setTimeout(() => resolve(null), 5000)),
    ]);
  }

  function applyNotificationState(state: any) {
    pushServerEnabled.value = !!state.enabled;
    notifications.value = state.items || [];
    unreadNotifications.value = Number(state.unreadCount) || 0;
  }

  async function loadNotificationState() {
    notificationSupportReason.value = notificationSupport();
    notificationsSupported.value = notificationSupportReason.value === 'ok';
    try {
      const state = await api('/notifications');
      applyNotificationState(state);
      if (!notificationsSupported.value) return;
      pushPermission.value = Notification.permission;
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      pushSubscribed.value = !!subscription;
    } catch (e) {
      pushError.value = (e as Error).message;
    }
  }

  async function loadNotifications() {
    notificationsLoading.value = true;
    try {
      applyNotificationState(await api('/notifications'));
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      notificationsLoading.value = false;
    }
  }

  function toggleNotifications() {
    notificationsOpen.value = !notificationsOpen.value;
    if (notificationsOpen.value) void loadNotifications();
  }

  function closeNotifications() {
    notificationsOpen.value = false;
  }

  async function markNotificationRead(item: any) {
    if (!item || item.readAt) return;
    item.readAt = new Date().toISOString();
    unreadNotifications.value = Math.max(0, unreadNotifications.value - 1);
    try {
      await api(`/notifications/${encodeURIComponent(item.id)}/read`, { method: 'POST' });
    } catch (e) {
      error.value = (e as Error).message;
    }
  }

  async function markAllNotificationsRead() {
    if (!unreadNotifications.value) return;
    try {
      await api('/notifications/read-all', { method: 'POST' });
      const now = new Date().toISOString();
      notifications.value = notifications.value.map((item) => ({
        ...item,
        readAt: item.readAt || now,
      }));
      unreadNotifications.value = 0;
    } catch (e) {
      error.value = (e as Error).message;
    }
  }

  async function clearNotifications() {
    try {
      await api('/notifications', { method: 'DELETE' });
      notifications.value = [];
      unreadNotifications.value = 0;
    } catch (e) {
      error.value = (e as Error).message;
    }
  }

  async function openNotification(item: any) {
    await markNotificationRead(item);
    notificationsOpen.value = false;
    const target = parseNotificationTarget(item?.link);
    if (item?.kind === 'knowledge' && !target.knowledgeRunId) {
      setPage('knowledge');
      await openConversationModal();
      return;
    }
    if (!hasNotificationTarget(target)) {
      if (item?.kind === 'delivery') target.page = 'deliveries';
      else if (item?.kind === 'order-scheduled') target.page = 'orders';
      else if (item?.kind === 'order' && item?.chatId === '__simulation__') target.page = 'orders';
      else if (item?.kind === 'test') target.page = 'inbox';
      else if (item?.kind === 'knowledge') target.page = 'knowledge';
      else if (item?.chatId) target.chatId = String(item.chatId);
    }
    await openNotificationTarget(target);
  }

  async function enableNotifications() {
    if (!notificationsSupported.value || pushBusy.value) return;
    pushBusy.value = true;
    pushError.value = '';
    try {
      const permission = await Notification.requestPermission();
      pushPermission.value = permission;
      if (permission !== 'granted') {
        pushError.value = 'Permissão de notificações não concedida.';
        return;
      }
      const state = await api('/notifications');
      pushServerEnabled.value = !!state.enabled;
      if (!state.enabled || !state.publicKey) {
        pushError.value = 'O servidor ainda não tem as chaves de notificação configuradas.';
        return;
      }
      const registration = await activeRegistration();
      if (!registration) {
        pushError.value = 'Serviço de notificações indisponível. Instale o app e abra pelo ícone.';
        return;
      }
      let subscription = await registration.pushManager.getSubscription();
      if (!subscription)
        subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(state.publicKey) as BufferSource,
        });
      await api('/notifications/subscribe', {
        method: 'POST',
        body: JSON.stringify(subscription.toJSON()),
      });
      pushSubscribed.value = true;
      showToast('success', 'Notificações ativadas neste dispositivo.');
    } catch (e) {
      pushError.value = (e as Error).message;
    } finally {
      pushBusy.value = false;
    }
  }

  async function disableNotifications() {
    if (pushBusy.value) return;
    pushBusy.value = true;
    pushError.value = '';
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = registration ? await registration.pushManager.getSubscription() : null;
      if (subscription) {
        await api('/notifications/unsubscribe', {
          method: 'POST',
          body: JSON.stringify({ endpoint: subscription.endpoint }),
        });
        await subscription.unsubscribe();
      }
      pushSubscribed.value = false;
      showToast('success', 'Notificações desativadas neste dispositivo.');
    } catch (e) {
      pushError.value = (e as Error).message;
    } finally {
      pushBusy.value = false;
    }
  }

  async function sendTestNotification() {
    if (pushTesting.value) return;
    pushTesting.value = true;
    pushError.value = '';
    try {
      const result = await api('/notifications/test', { method: 'POST' });
      if (result.skipped) pushError.value = 'O servidor ainda não tem as chaves de notificação.';
      else if (result.sent) showToast('success', 'Notificação de teste enviada.');
      else if (result.removed)
        pushError.value =
          'A inscrição deste dispositivo expirou ou usa uma chave antiga. Ative as notificações novamente.';
      else if (result.failed)
        pushError.value = `Falha ao entregar no serviço de push${
          result.errors?.length ? ` (código ${result.errors.join(', ')})` : ''
        }. Verifique as chaves VAPID no servidor.`;
      else
        pushError.value =
          'Nenhum dispositivo inscrito para esta conta. Ative as notificações novamente.';
    } catch (e) {
      pushError.value = (e as Error).message;
    } finally {
      pushTesting.value = false;
    }
  }

  async function openChatById(chatId: string) {
    if (!chatId) return;
    setPage('inbox');
    search.value = '';
    filter.value = '';
    if (!chats.value.some((chat) => chat.chatId === chatId)) {
      try {
        await loadChats();
      } catch (e) {
        error.value = (e as Error).message;
        return;
      }
    }
    const chat = chats.value.find((item) => item.chatId === chatId);
    if (!chat) {
      showToast('warning', 'A conversa que solicitou atendimento não está mais disponível.');
      return;
    }
    await selectChat(chat);
  }

  function parseNotificationTarget(value: string | null | undefined): NotificationTarget {
    const target: NotificationTarget = { chatId: '', knowledgeRunId: '', page: null };
    if (!value) return target;
    try {
      const url = new URL(String(value), window.location.origin);
      if (url.origin !== window.location.origin) return target;
      target.chatId = url.searchParams.get('chat') || '';
      target.knowledgeRunId = url.searchParams.get('knowledge') || '';
      const hash = url.hash.replace(/^#/, '');
      if (isPage(hash)) target.page = hash;
    } catch {
      // Link inválido: nenhum destino.
    }
    return target;
  }

  function hasNotificationTarget(target: NotificationTarget) {
    return !!target.chatId || !!target.knowledgeRunId || !!target.page;
  }

  async function openNotificationTarget(target: NotificationTarget) {
    if (target.chatId) {
      await openChatById(target.chatId);
      return;
    }
    if (target.knowledgeRunId) {
      await openConversationRun(target.knowledgeRunId);
      return;
    }
    if (target.page) {
      setPage(target.page);
      if (target.page === 'inbox')
        void loadChats().catch((e) => (error.value = (e as Error).message));
    }
  }

  function consumeNotificationTargetFromUrl() {
    const target = parseNotificationTarget(window.location.href);
    if (target.chatId || target.knowledgeRunId) {
      const url = new URL(window.location.href);
      url.searchParams.delete('chat');
      url.searchParams.delete('knowledge');
      window.history.replaceState(null, '', `${url.pathname}${url.search}${url.hash}`);
    }
    return target;
  }

  async function flushPendingTarget() {
    if (!pendingTarget || !me.value) return;
    const target = pendingTarget;
    pendingTarget = null;
    await openNotificationTarget(target);
  }

  function onServiceWorkerMessage(event: MessageEvent) {
    const data = event.data || {};
    if (data.type !== 'open-notification' && data.type !== 'open-chat') return;
    const target = parseNotificationTarget(data.url);
    if (!hasNotificationTarget(target) && data.chatId) target.chatId = String(data.chatId);
    if (!hasNotificationTarget(target)) return;
    if (me.value) void openNotificationTarget(target);
    else pendingTarget = target;
    event.ports?.[0]?.postMessage({ ok: true });
  }

  function setPage(value: Page, updateUrl = true) {
    if (value === 'orders' && settings.value && !settings.value.ordersEnabled) value = 'home';
    if (value === 'deliveries' && settings.value && !settings.value.deliveryQuoteEnabled)
      value = 'home';
    if (value === 'payments' && settings.value && !settings.value.mercadoPagoEnabled)
      value = 'home';
    page.value = value;
    if (updateUrl && window.location.hash !== `#${value}`)
      window.history.pushState(null, '', `#${value}`);
    menuOpen.value = false;
    if (value === 'inbox') {
      handoffCount.value = 0;
      if (settings.value?.simulationEnabled) void refreshSimulation().catch(() => {});
    }
    if (value === 'settings') refreshWhatsappStatus().catch(() => {});
    if (value === 'knowledge') {
      loadCategories().catch((e) => (error.value = e.message));
      loadTopics().catch((e) => (error.value = e.message));
    }
    if (value === 'orders') loadOrders().catch(() => {});
    if (value === 'deliveries') loadDeliveries().catch(() => {});
    if (value === 'home') loadHomeOverview().catch(() => {});
    if (value === 'results') loadResults().catch(() => {});
  }

  watch(
    () => settings.value?.ordersEnabled,
    (enabled) => {
      if (settings.value && !enabled && page.value === 'orders') setPage('home', false);
    },
  );

  watch(
    () => [settings.value?.ordersEnabled, settings.value?.deliveryQuoteEnabled],
    () => {
      if (page.value === 'home' && homeOverview.value) loadHomeOverview().catch(() => {});
      if (page.value === 'results' && results.value) loadResults().catch(() => {});
    },
  );

  watch(
    () => settings.value?.deliveryQuoteEnabled,
    (enabled) => {
      if (settings.value && !enabled && page.value === 'deliveries') setPage('home', false);
    },
  );

  watch(
    () => settings.value?.mercadoPagoEnabled,
    (enabled) => {
      if (settings.value && !enabled && page.value === 'payments') setPage('home', false);
    },
  );

  function scheduleChatSearch() {
    clearTimeout(searchTimer);
    searchTimer = setTimeout(() => loadChats().catch((e) => (error.value = e.message)), 500);
  }

  function scheduleKnowledgeSearch() {
    clearTimeout(knowledgeTimer);
    knowledgeTimer = setTimeout(() => loadTopics().catch((e) => (error.value = e.message)), 500);
  }

  async function loadOrders(more = false) {
    const request = ++ordersRequest;
    ordersLoading.value = true;
    ordersError.value = '';
    try {
      const q = new URLSearchParams({ cursor: String(more ? ordersCursor.value || 0 : 0) });
      if (ordersStatus.value) q.set('status', ordersStatus.value);
      const search = ordersSearch.value.trim();
      if (search) q.set('search', search);
      const data = await api('/orders?' + q);
      if (request !== ordersRequest) return;
      orders.value = more ? [...orders.value, ...data.items] : data.items;
      ordersCursor.value = data.nextCursor;
    } catch (e) {
      if (request === ordersRequest) ordersError.value = (e as Error).message;
    } finally {
      if (request === ordersRequest) ordersLoading.value = false;
    }
  }

  async function searchAddresses(query: string) {
    const data = (await api(`/geocode?q=${encodeURIComponent(query)}`)) as {
      items: {
        label: string;
        street: string;
        number: string;
        neighborhood: string;
        city: string;
        state: string;
        postalCode: string;
      }[];
    };
    return data.items;
  }

  async function loadDeliveries() {
    deliveriesLoading.value = true;
    deliveriesError.value = '';
    try {
      const data = (await api('/deliveries')) as {
        items: DeliveryItem[];
        standalone?: StandaloneDelivery[];
        providers: DeliveryProviders;
      };
      deliveries.value = data.items;
      standaloneDeliveries.value = data.standalone || [];
      deliveryProviders.value = data.providers;
    } catch (e) {
      deliveriesError.value = (e as Error).message;
    } finally {
      deliveriesLoading.value = false;
    }
  }

  async function loadHomeOverview() {
    const request = ++homeRequest;
    homeLoading.value = true;
    homeError.value = '';
    try {
      const data = (await api('/home')) as HomeOverview;
      if (request !== homeRequest) return;
      homeOverview.value = data;
      handoffCount.value = data.conversations.waiting;
    } catch (e) {
      if (request === homeRequest) homeError.value = (e as Error).message;
    } finally {
      if (request === homeRequest) homeLoading.value = false;
    }
  }

  const resultsDayCount: Record<ResultsPeriod, number> = {
    today: 1,
    '7d': 7,
    '30d': 30,
    all: 0,
  };

  async function loadResults() {
    const request = ++resultsRequest;
    resultsLoading.value = true;
    resultsError.value = '';
    const period = resultsPeriod.value;
    const now = new Date();
    const to = new Date(now.getFullYear(), now.getMonth(), now.getDate() + 1);
    const from = new Date(
      now.getFullYear(),
      now.getMonth(),
      now.getDate() - resultsDayCount[period] + 1,
    );
    const query = new URLSearchParams({
      to: to.toISOString(),
      timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    });
    if (period === 'all') query.set('all', 'true');
    else query.set('from', from.toISOString());
    try {
      const data = (await api(`/dashboard?${query}`)) as ResultsPayload;
      if (request !== resultsRequest) return;
      results.value = data;
    } catch (e) {
      if (request === resultsRequest) resultsError.value = (e as Error).message;
    } finally {
      if (request === resultsRequest) resultsLoading.value = false;
    }
  }

  function setResultsPeriod(period: ResultsPeriod) {
    if (resultsPeriod.value === period) return;
    resultsPeriod.value = period;
    results.value = null;
    void loadResults();
  }

  function scheduleHomeRefresh() {
    if (page.value !== 'home') return;
    clearTimeout(homeRefreshTimer);
    homeRefreshTimer = setTimeout(() => void loadHomeOverview(), 500);
  }

  function openWaitingConversations() {
    filter.value = 'WAITING_HUMAN';
    search.value = '';
    setPage('inbox');
    loadChats().catch(() => {});
  }

  function openOrdersToReview() {
    ordersSearch.value = '';
    ordersStatus.value = 'AWAITING_REVIEW';
    setPage('orders');
  }

  function openOrders() {
    ordersSearch.value = '';
    ordersStatus.value = '';
    setPage('orders');
  }

  function openDeliveries() {
    deliveriesSearch.value = '';
    deliveriesStatusFilter.value = 'all';
    setPage('deliveries');
  }

  function openDeliverySearch(term: string | number) {
    deliveriesStatusFilter.value = 'all';
    deliveriesSearch.value = String(term ?? '').trim();
    setPage('deliveries');
  }

  async function quoteStandaloneDelivery(address: Record<string, string>) {
    const data = (await api('/delivery/quote', {
      method: 'POST',
      body: JSON.stringify({ address }),
    })) as { quote: any };
    return data.quote;
  }

  async function cancelStandaloneDelivery(delivery: StandaloneDelivery) {
    const confirmed = await askConfirm({
      title: 'Cancelar entrega',
      message: `Cancelar a entrega de ${delivery.recipientName || 'destinatário'}? O histórico continuará disponível.`,
      confirmLabel: 'Cancelar entrega',
    });
    if (!confirmed) return false;
    standaloneRefreshingId.value = delivery._id;
    try {
      await api(`/deliveries/${encodeURIComponent(delivery._id)}/cancel`, {
        method: 'POST',
      });
      await loadDeliveries();
      showToast('success', 'Entrega cancelada.');
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      standaloneRefreshingId.value = '';
    }
  }

  async function deleteStandaloneDelivery(delivery: StandaloneDelivery) {
    const confirmed = await askConfirm({
      title: 'Excluir entrega',
      message: 'Excluir este histórico de entrega avulsa? Essa ação não pode ser desfeita.',
      confirmLabel: 'Excluir',
      danger: true,
    });
    if (!confirmed) return false;
    standaloneRefreshingId.value = delivery._id;
    try {
      await api(`/deliveries/${encodeURIComponent(delivery._id)}`, { method: 'DELETE' });
      await loadDeliveries();
      showToast('success', 'Histórico de entrega excluído.');
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      standaloneRefreshingId.value = '';
    }
  }

  async function cancelOrderDelivery(order: Order) {
    if (!order.delivery) return false;
    const confirmed = await askConfirm({
      title: 'Cancelar entrega',
      message:
        'Cancelar a entrega deste pedido? O pedido continua confirmado para você tentar outra entrega.',
      confirmLabel: 'Cancelar entrega',
    });
    if (!confirmed || orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/delivery/cancel`, {
        method: 'POST',
      });
      showToast('success', 'Entrega do pedido cancelada.');
      await loadOrders();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function refreshStandaloneDelivery(delivery: StandaloneDelivery) {
    if (standaloneRefreshingId.value) return false;
    standaloneRefreshingId.value = delivery._id;
    try {
      await api(`/deliveries/${encodeURIComponent(delivery._id)}/refresh`, {
        method: 'POST',
      });
      await loadDeliveries();
      showToast('success', 'Status da entrega atualizado.');
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      standaloneRefreshingId.value = '';
    }
  }

  async function createStandaloneDelivery(input: {
    address: Record<string, string>;
    recipientName: string;
    recipientPhone: string;
    packageDescription: string;
    packageQuantity: number;
    weightKg: number;
    dimensions: string;
  }) {
    const data = (await api('/deliveries', {
      method: 'POST',
      body: JSON.stringify({ ...input, paymentConfirmed: true }),
    })) as { delivery: StandaloneDelivery };
    showToast('success', 'Entrega avulsa solicitada.');
    await loadDeliveries();
    return data.delivery;
  }

  function scheduleOrderSearch() {
    clearTimeout(ordersSearchTimer);
    ordersSearchTimer = setTimeout(() => loadOrders().catch(() => {}), 500);
  }

  function setOrdersStatus(status: OrderStatus | '') {
    ordersStatus.value = status;
    loadOrders().catch(() => {});
  }

  function openOrderSearch(term: string | number) {
    ordersStatus.value = '';
    ordersSearch.value = String(term ?? '').trim();
    setPage('orders');
  }

  async function openOrderChat(order: Order) {
    if (order.chatId === '__simulation__') {
      setPage('inbox');
      search.value = '';
      filter.value = '';
      const simulationChat = visibleChats.value.find((chat) => chat.simulation);
      if (simulationChat) await selectChat(simulationChat);
      else
        showToast('warning', 'Ative a simulação nas configurações para abrir a conversa de teste.');
      return;
    }
    await openChatById(order.chatId);
  }

  async function confirmOrder(
    order: Order,
    input: {
      notify: boolean;
      orderValueCents: number;
      paymentConfirmed: boolean;
      waiveDeliveryFee: boolean;
      chargeCustomer: boolean;
    },
  ) {
    if (orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      const result = await api(`/orders/${encodeURIComponent(order._id)}/confirm`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const isSimulation = order.origin === 'simulation';
      showToast(
        result.noticeSent === false ? 'warning' : 'success',
        result.noticeSent === false
          ? input.chargeCustomer
            ? isSimulation
              ? 'Pedido de simulação confirmado, mas o link não foi exibido na conversa.'
              : 'Pedido confirmado, mas a mensagem com o link não foi enviada pelo WhatsApp. Reenvie em Pagamentos.'
            : isSimulation
              ? 'Pedido confirmado, mas o aviso não foi exibido na simulação.'
              : 'Pedido confirmado, mas o aviso ao cliente não foi confirmado pelo WhatsApp.'
          : input.chargeCustomer
            ? isSimulation
              ? 'Pedido de simulação confirmado e link exibido na conversa de simulação.'
              : 'Pedido confirmado e link de pagamento enviado ao cliente.'
            : input.notify
              ? isSimulation
                ? 'Pedido confirmado e aviso exibido na simulação.'
                : 'Pedido confirmado e cliente avisado.'
              : isSimulation
                ? 'Pedido confirmado sem aviso na simulação.'
                : 'Pedido confirmado sem avisar o cliente.',
      );
      await loadOrders();
      await loadChats();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function cancelOrder(order: Order, input: { notify: boolean; reason: string }) {
    if (orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      const result = await api(`/orders/${encodeURIComponent(order._id)}/cancel`, {
        method: 'POST',
        body: JSON.stringify(input),
      });
      const isSimulation = order.origin === 'simulation';
      showToast(
        result.noticeSent === false ? 'warning' : 'success',
        result.noticeSent === false
          ? isSimulation
            ? 'Pedido cancelado, mas o aviso não foi exibido na simulação.'
            : 'Pedido cancelado, mas o aviso ao cliente não foi confirmado pelo WhatsApp.'
          : input.notify
            ? isSimulation
              ? 'Pedido cancelado e aviso exibido na simulação.'
              : 'Pedido cancelado e cliente avisado.'
            : isSimulation
              ? 'Pedido cancelado sem aviso na simulação.'
              : 'Pedido cancelado sem avisar o cliente.',
      );
      await loadOrders();
      await loadChats();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function completeOrder(order: Order) {
    const confirmed = await askConfirm({
      title: 'Finalizar pedido',
      message:
        'Marcar este pedido como finalizado? Ele continuará disponível para consulta. O cliente não recebe mensagem automática.',
      confirmLabel: 'Finalizar pedido',
    });
    if (!confirmed || orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/complete`, { method: 'POST' });
      showToast('success', 'Pedido finalizado.');
      await loadOrders();
      await loadChats();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  function orderMoney(cents: number) {
    return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(
      Math.max(0, cents) / 100,
    );
  }

  async function confirmPayment(order: Order) {
    const deliveryFee =
      order.fulfillment === 'DELIVERY' && !order.deliveryFeeWaived
        ? order.deliveryFeeCents || order.quote?.feeCents || 0
        : 0;
    const total = (order.orderValueCents || 0) + deliveryFee;
    if (total <= 0) {
      showToast('error', 'Informe o valor do pedido antes de marcar o pagamento.');
      return false;
    }
    const confirmed = await askConfirm({
      title: 'Confirmar pagamento',
      message: `Confirmar o pagamento de ${orderMoney(total)} para este pedido? Isso libera a solicitação de entrega.`,
      confirmLabel: 'Confirmar pagamento',
    });
    if (!confirmed || orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/payment`, {
        method: 'POST',
        body: JSON.stringify({ orderValueCents: order.orderValueCents }),
      });
      showToast('success', 'Pagamento confirmado.');
      await loadOrders();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function requestDelivery(order: Order, weightKg: number) {
    if (
      !(order.payment
        ? ['paid', 'paid_manual'].includes(order.payment.state)
        : order.paymentConfirmedAt)
    ) {
      showToast('error', 'Confirme o pagamento antes de solicitar a entrega.');
      return false;
    }
    if (!order.quote) {
      showToast('error', 'Calcule a entrega antes de solicitar.');
      return false;
    }
    if (!weightKg || weightKg > 20) {
      showToast('error', 'O peso deve ser de até 20 kg por volume.');
      return false;
    }
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/delivery`, {
        method: 'POST',
        body: JSON.stringify({ weightKg }),
      });
      showToast('success', 'Entrega solicitada.');
      await loadOrders();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function refreshDelivery(order: Order) {
    if (orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/delivery/refresh`, {
        method: 'POST',
      });
      await loadOrders();
      showToast('success', 'Status da entrega atualizado.');
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function quoteOrder(order: Order) {
    if (orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}/quote`, { method: 'POST' });
      showToast('success', 'Cotação de entrega atualizada.');
      await loadOrders();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function deleteOrder(order: Order) {
    if (orderSavingId.value) return false;
    orderSavingId.value = order._id;
    try {
      await api(`/orders/${encodeURIComponent(order._id)}`, { method: 'DELETE' });
      showToast('success', 'Pedido excluído.');
      await loadOrders();
      await loadChats();
      return true;
    } catch (e) {
      showToast('error', (e as Error).message);
      return false;
    } finally {
      orderSavingId.value = '';
    }
  }

  async function updateOrder(order: Order, input: OrderInput) {
    if (orderSavingId.value) return null;
    orderSavingId.value = order._id;
    try {
      const updated = await api(`/orders/${encodeURIComponent(order._id)}`, {
        method: 'PATCH',
        body: JSON.stringify(input),
      });
      orders.value = orders.value.map((item) => (item._id === order._id ? updated : item));
      showToast('success', 'Pedido atualizado.');
      return updated as Order;
    } catch (e) {
      showToast('error', (e as Error).message);
      return null;
    } finally {
      orderSavingId.value = '';
    }
  }

  function clearQr() {
    if (qr.value) URL.revokeObjectURL(qr.value);
    qr.value = '';
    lastQrAt = 0;
  }

  const sessionLabel = (status?: string) =>
    (
      ({
        WORKING: 'Conectado',
        SCAN_QR_CODE: 'Aguardando leitura do QR Code',
        STARTING: 'Preparando conexão',
        STOPPED: 'Desconectado',
        FAILED: 'Falha na conexão',
        UNAVAILABLE: 'Status indisponível',
        PASSKEY_REQUIRED: 'Confirmação no celular necessária',
        PASSKEY_CONFIRMATION_REQUIRED: 'Confirmação no celular necessária',
      }) as Record<string, string>
    )[status || ''] || 'Verificando conexão';

  async function act(fn: () => Promise<unknown>) {
    busy.value = true;
    error.value = '';
    try {
      await fn();
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      busy.value = false;
    }
  }

  async function signIn(credentials?: { login: string; password: string }) {
    const submittedLogin = String(credentials?.login ?? login.value).trim();
    const submittedPassword = String(credentials?.password ?? password.value);
    if (!submittedLogin || !submittedPassword) {
      error.value = 'Informe o login e a senha.';
      return;
    }
    await act(async () => {
      me.value = await api('/auth/login', {
        method: 'POST',
        body: JSON.stringify({ login: submittedLogin, password: submittedPassword }),
      });
      localStorage.setItem(authHintKey, '1');
      password.value = '';
      if (installedPwa()) showHomeOnEntry();
      await load();
      connectWs();
      startStatusTimer();
      await flushPendingTarget();
    });
  }

  async function signOut() {
    if (busy.value || signingOut.value) return;
    signingOut.value = true;
    busy.value = true;
    try {
      clearToasts();
      cancelDictation();
      await api('/auth/logout', { method: 'POST' });
      conversationRunRequest++;
      stopConversationPolling();
      conversationModalOpen.value = false;
      conversationSuggestions.value = [];
      conversationRun.value = null;
      conversationRunLoading.value = false;
      conversationStarting.value = false;
      conversationError.value = '';
      conversationFrom.value = dateOnlyDaysAgo(30);
      conversationTo.value = localTodayDateOnly();
      conversationPeriodPreset.value = '30';
      selectedSuggestion.value = null;
      pendingTarget = null;
      ws?.close();
      clearQr();
      if (statusTimer) clearInterval(statusTimer);
      statusTimer = undefined;
      localStorage.removeItem(authHintKey);
      localStorage.removeItem(navCacheKey);
      navOrdersEnabled.value = false;
      navDeliveryEnabled.value = false;
      navPaymentsEnabled.value = false;
      me.value = null;
      selected.value = null;
      settings.value = null;
      simulation.value = null;
      clearSimulationImage();
      chats.value = [];
      messages.value = [];
      handoffCount.value = 0;
      editor.value = '';
      categoryRows.value = [];
      orders.value = [];
      ordersCursor.value = null;
      ordersError.value = '';
      deliveries.value = [];
      standaloneDeliveries.value = [];
      deliveriesSearch.value = '';
      deliveriesStatusFilter.value = 'all';
      homeOverview.value = null;
      homeError.value = '';
      results.value = null;
      resultsError.value = '';
      resultsPeriod.value = '7d';
      clearTimeout(ordersSearchTimer);
      clearTimeout(homeRefreshTimer);
      menuOpen.value = false;
    } finally {
      signingOut.value = false;
      busy.value = false;
    }
  }

  async function load() {
    try {
      await loadSession();
    } catch (e) {
      session.value = {
        status: 'UNAVAILABLE',
        reason: 'Não foi possível consultar o WhatsApp. Verifique se o serviço está ativo.',
      };
      qrMessage.value = (e as Error).message;
    }
    const results = await Promise.allSettled([
      loadChats(),
      loadSettings(),
      loadTopics(),
      loadCategories(),
    ]);
    const failed = results.find((result) => result.status === 'rejected');
    if (failed?.status === 'rejected')
      error.value = String(failed.reason?.message || failed.reason);
    if (page.value === 'orders' && settings.value?.ordersEnabled) void loadOrders();
    if (page.value === 'deliveries' && settings.value?.deliveryQuoteEnabled) void loadDeliveries();
    if (page.value === 'home') void loadHomeOverview();
    if (page.value === 'results') void loadResults();
    void loadNotificationState();
  }

  async function loadChats(more = false) {
    const request = ++chatsRequest;
    chatsLoading.value = true;
    try {
      if (session.value?.status !== 'WORKING') {
        chats.value = [];
        cursor.value = null;
        return;
      }
      const q = new URLSearchParams({ cursor: String(more ? cursor.value || 0 : 0) });
      if (search.value) q.set('search', search.value);
      if (filter.value) q.set('state', filter.value);
      const data = await api('/conversations?' + q);
      if (request !== chatsRequest) return;
      chats.value = more ? [...chats.value, ...data.items] : data.items;
      cursor.value = data.nextCursor;
      if (selected.value)
        selected.value =
          chats.value.find((c) => c.chatId === selected.value?.chatId) || selected.value;
    } finally {
      if (request === chatsRequest) chatsLoading.value = false;
    }
  }

  async function selectChat(chat: Chat) {
    selected.value = chat;
    if (chat.simulation)
      simulationRole.value = simulation.value?.state === 'HUMAN' ? 'attendant' : 'customer';
    messages.value = [];
    msgCursor.value = 0;
    await nextTick();
    composerInput.value?.focus({ preventScroll: true });
    await loadMessages(false, true);
  }

  async function loadMessages(more = false, openAtLatest = false) {
    if (!selected.value) return;
    const request = ++messagesRequest;
    messagesLoading.value = true;
    try {
      const chatId = selected.value.chatId;
      const viewport = messagesViewport.value;
      const previousHeight = viewport?.scrollHeight || 0;
      const previousTop = viewport?.scrollTop || 0;
      const nearBottom =
        !viewport || viewport.scrollHeight - viewport.scrollTop - viewport.clientHeight < 100;
      const data = selected.value.simulation
        ? await api('/simulation')
        : await api(
            `/conversations/${encodeURIComponent(chatId)}/messages?cursor=${more ? msgCursor.value || 0 : 0}`,
          );
      if (request !== messagesRequest) return;
      if (selected.value?.simulation) simulation.value = data;
      if (selected.value?.chatId !== chatId) return;
      messages.value = more ? [...messages.value, ...data.items] : data.items;
      msgCursor.value = data.nextCursor;
      await nextTick();
      const current = messagesViewport.value;
      if (!current) return;
      if (more) current.scrollTop = current.scrollHeight - previousHeight + previousTop;
      else if (openAtLatest || nearBottom) current.scrollTop = current.scrollHeight;
    } finally {
      if (request === messagesRequest) messagesLoading.value = false;
    }
  }

  function onComposerKeydown(event: KeyboardEvent) {
    if (
      event.key !== 'Enter' ||
      event.isComposing ||
      event.shiftKey ||
      event.altKey ||
      event.metaKey
    )
      return;
    event.preventDefault();
    void send();
  }

  async function send() {
    if (
      busy.value ||
      !selected.value ||
      (!editor.value.trim() && !(selected.value.simulation && simulationImage.value))
    )
      return;
    await act(async () => {
      if (selected.value!.simulation) {
        const text = editor.value;
        const image = simulationImage.value;
        try {
          const path =
            simulation.value?.state === 'HUMAN' && simulationRole.value === 'attendant'
              ? '/simulation/attendant'
              : '/simulation';
          const data = await api(path, {
            method: 'POST',
            body: JSON.stringify({
              text,
              ...(image ? { imageDataUrl: await imageDataUrl(image) } : {}),
            }),
          });
          editor.value = '';
          clearSimulationImage();
          simulation.value = data;
          messages.value = data.items;
          msgCursor.value = null;
          if (data.decision === 'no_reply')
            showToast('info', 'A IA não responderia a esta mensagem.');
          await nextTick();
          if (messagesViewport.value)
            messagesViewport.value.scrollTop = messagesViewport.value.scrollHeight;
        } catch (e) {
          await loadSimulation();
          messages.value = simulation.value?.items || [];
          throw e;
        }
        return;
      }
      await api(`/conversations/${encodeURIComponent(selected.value!.chatId)}/send`, {
        method: 'POST',
        body: JSON.stringify({ text: editor.value }),
      });
      editor.value = '';
      await loadMessages();
      await loadChats();
    });
  }

  async function changeSimulationState(action: 'assume' | 'close') {
    await act(async () => {
      simulation.value = await api('/simulation/' + action, { method: 'POST' });
      messages.value = simulation.value?.items || [];
      simulationRole.value = action === 'assume' ? 'attendant' : 'customer';
      editor.value = '';
      clearSimulationImage();
      await nextTick();
      if (messagesViewport.value)
        messagesViewport.value.scrollTop = messagesViewport.value.scrollHeight;
    });
  }

  async function retrySimulation() {
    await act(async () => {
      const data = await api('/simulation/retry', { method: 'POST' });
      simulation.value = data;
      messages.value = data.items;
      showToast(
        data.decision === 'no_reply' ? 'info' : 'success',
        data.decision === 'no_reply'
          ? 'A IA não responderia a esta mensagem.'
          : 'Resposta da IA recebida.',
      );
      await nextTick();
      if (messagesViewport.value)
        messagesViewport.value.scrollTop = messagesViewport.value.scrollHeight;
    });
  }

  async function clearSimulation() {
    await act(async () => {
      simulation.value = await api('/simulation', { method: 'DELETE' });
      messages.value = [];
      editor.value = '';
      clearSimulationImage();
      simulationRole.value = 'customer';
      msgCursor.value = null;
      void loadNotifications();
      showToast('success', 'Simulação limpa.');
    });
  }

  function requestStateChange(action: StateAction) {
    if (!selected.value) return;
    stateDialog.value = {
      action,
      chatId: selected.value.chatId,
      name: selected.value.name || selected.value.pushname || selected.value.chatId.split('@')[0],
    };
  }

  function closeStateDialog() {
    if (!busy.value) stateDialog.value = null;
  }

  async function confirmStateChange(notify: boolean) {
    const dialog = stateDialog.value;
    if (!dialog) return;
    await changeState(dialog.action, notify);
    stateDialog.value = null;
  }

  async function changeState(action: StateAction, notify = true) {
    if (!selected.value) return;
    await act(async () => {
      const result = await api(
        `/conversations/${encodeURIComponent(selected.value!.chatId)}/${action}`,
        { method: 'POST', body: JSON.stringify({ notify }) },
      );
      selected.value = {
        ...selected.value!,
        conversation: {
          ...selected.value!.conversation,
          state: result.state,
          assignedTo: result.assignedTo,
          handoffReason: result.handoffReason,
        },
      };
      if (result.noticeSent === false)
        showToast(
          'warning',
          `Atendimento ${action === 'takeover' ? 'assumido' : 'encerrado'}, mas o aviso ao cliente não foi confirmado pelo WhatsApp.`,
        );
      else if (!notify)
        showToast(
          'success',
          action === 'takeover'
            ? 'Atendimento assumido sem avisar o cliente.'
            : 'Atendimento encerrado sem avisar o cliente.',
        );
      else
        showToast(
          'success',
          action === 'takeover' ? 'Atendimento assumido.' : 'Atendimento encerrado.',
        );
      try {
        await loadChats();
      } catch (e) {
        showToast(
          'warning',
          `Estado alterado. A lista não pôde ser atualizada: ${(e as Error).message}`,
        );
      }
    });
  }

  async function suggestReply(m: Msg) {
    if (!selected.value || !m.id) return;
    await act(async () => {
      const r = await api(
        `/conversations/${encodeURIComponent(selected.value!.chatId)}/suggest-reply`,
        { method: 'POST', body: JSON.stringify({ messageId: m.id }) },
      );
      editor.value = r.text;
      showToast(
        r.text ? 'success' : 'info',
        r.text
          ? 'Sugestão inserida no editor. Revise antes de enviar.'
          : 'Sem resposta fundamentada para sugerir.',
      );
    });
  }

  function isMediaMessage(m: Msg) {
    const type = String(m.type || '').toLowerCase();
    const mime = String(m.media?.mimetype || '').toLowerCase();
    return (
      type === 'image' ||
      type === 'audio' ||
      type === 'ptt' ||
      mime.startsWith('image/') ||
      mime.startsWith('audio/')
    );
  }

  async function fromMessage(m: Msg) {
    const chatId = selected.value?.chatId;
    let question = m.body || '';
    let mediaKind = '';
    if (isMediaMessage(m)) {
      if (!chatId || !m.id || resolvingMessageId.value) {
        if (!resolvingMessageId.value)
          showToast('error', 'Não foi possível identificar a mídia desta mensagem.');
        return;
      }
      resolvingMessageId.value = m.id;
      try {
        const result = await api(`/conversations/${encodeURIComponent(chatId)}/message-content`, {
          method: 'POST',
          body: JSON.stringify({ messageId: m.id }),
        });
        question = String(result.text || '');
        mediaKind = String(result.kind || '');
      } catch (e) {
        showToast('error', (e as Error).message);
        return;
      } finally {
        if (resolvingMessageId.value === m.id) resolvingMessageId.value = '';
      }
    }
    setPage('knowledge');
    draftQuestion.value = question.slice(0, 4000);
    draftNotes.value = '';
    if (mediaKind === 'image')
      showToast('success', 'Imagem descrita pela IA. Revise a pergunta antes de gerar o rascunho.');
    else if (mediaKind === 'audio')
      showToast(
        'success',
        'Áudio transcrito pela IA. Revise a pergunta antes de gerar o rascunho.',
      );
    await openDraftModal(false);
  }

  async function loadSession() {
    session.value = await api('/whatsapp/session');
    lastSessionCheckAt.value = Date.now();
    if (session.value.status === 'WORKING') {
      clearQr();
      pairingCode.value = '';
      pairingError.value = '';
      qrMessage.value = '';
    }
    return session.value;
  }

  let whatsappRefresh: Promise<void> | undefined;

  function refreshWhatsappStatus(): Promise<void> {
    if (whatsappRefresh) return whatsappRefresh;
    statusRefreshing.value = true;
    whatsappRefresh = (async () => {
      try {
        const old = session.value?.status;
        await loadSession();
        if (old && old !== session.value.status)
          void loadChats().catch((e) => (error.value = (e as Error).message));
        if (
          page.value === 'settings' &&
          pairingMode.value === 'qr' &&
          session.value.status === 'SCAN_QR_CODE' &&
          (old !== 'SCAN_QR_CODE' || !qr.value || Date.now() - lastQrAt > 15000)
        )
          await loadQr();
        if (session.value.status === 'FAILED')
          qrMessage.value = 'A conexão falhou. Toque em Tentar novamente.';
      } catch (e) {
        session.value = { ...session.value, status: 'UNAVAILABLE' };
        qrMessage.value = (e as Error).message;
      }
    })().finally(() => {
      whatsappRefresh = undefined;
      statusRefreshing.value = false;
    });
    return whatsappRefresh;
  }

  async function connectWhatsapp() {
    await act(async () => {
      clearQr();
      pairingCode.value = '';
      pairingError.value = '';
      qrMessage.value = 'Preparando a conexão. Isso pode levar alguns segundos.';
      const result = await api('/whatsapp/connect', { method: 'POST' });
      session.value = { ...session.value, status: result.status };
      await refreshWhatsappStatus();
    });
  }

  async function loadQr() {
    if (qrLoading.value || session.value?.status !== 'SCAN_QR_CODE') return;
    qrLoading.value = true;
    try {
      const r = await fetch('/api/whatsapp/qr', { credentials: 'include', cache: 'no-store' });
      if (r.status === 202) {
        qrMessage.value = 'O QR Code está sendo preparado. Aguarde alguns segundos.';
        return;
      }
      if (!r.ok)
        throw new Error(
          r.status === 429
            ? 'Muitas consultas ao QR Code. Aguarde alguns segundos.'
            : 'Não foi possível carregar o QR Code.',
        );
      if (!r.headers.get('content-type')?.includes('image/png'))
        throw new Error('Resposta inesperada do WhatsApp.');
      const next = URL.createObjectURL(await r.blob());
      clearQr();
      qr.value = next;
      lastQrAt = Date.now();
      qrMessage.value = 'Abra o WhatsApp no celular e leia este código.';
    } catch (e) {
      qrMessage.value = (e as Error).message;
    } finally {
      qrLoading.value = false;
    }
  }

  async function requestPairingCode() {
    pairingError.value = '';
    pairingCode.value = '';
    const phoneNumber = pairingPhone.value.replace(/\D/g, '');
    if (!/^\d{10,15}$/.test(phoneNumber)) {
      pairingError.value = 'Informe DDI, DDD e número, somente dígitos.';
      return;
    }
    await act(async () => {
      try {
        const result = await api('/whatsapp/request-code', {
          method: 'POST',
          body: JSON.stringify({ phoneNumber }),
        });
        pairingCode.value = result.code;
      } catch (e) {
        pairingError.value = (e as Error).message;
      }
    });
  }

  function choosePairingMode(mode: 'qr' | 'code') {
    pairingMode.value = mode;
    pairingError.value = '';
    if (mode === 'qr') {
      pairingCode.value = '';
      void loadQr();
    }
  }

  async function disconnectWhatsapp() {
    await act(async () => {
      await api('/whatsapp/disconnect', { method: 'POST' });
      clearQr();
      pairingCode.value = '';
      pairingError.value = '';
      qrMessage.value = 'Sessão desconectada e credenciais removidas.';
      await loadSession();
    });
  }

  function commandLines(value: unknown, fallback: string) {
    const lines = Array.isArray(value)
      ? value
      : typeof value === 'string'
        ? value.split(/\r?\n/)
        : [];
    const commands = lines
      .filter((item): item is string => typeof item === 'string')
      .map((item) => item.trim())
      .filter(Boolean);
    return commands.length ? commands : [fallback];
  }

  function addAttendantInterval(day: AttendantDay) {
    if (day.intervals.length >= 4) return;
    const defaults = [
      { start: '08:00', end: '12:00' },
      { start: '13:00', end: '18:00' },
      { start: '18:00', end: '20:00' },
      { start: '20:00', end: '22:00' },
    ];
    day.intervals.push({ ...defaults[day.intervals.length] });
    scheduleError.value = '';
  }

  async function generateAttendantSchedule() {
    if (!settings.value || generatingSchedule.value) return;
    scheduleError.value = '';
    if (!settings.value.aiConfigured) {
      scheduleError.value = 'Configure o OpenRouter no servidor para gerar a agenda.';
      return;
    }
    const description = schedulePrompt.value.trim();
    if (description.length < 10) {
      scheduleError.value = 'Descreva os dias e horários em pelo menos 10 caracteres.';
      return;
    }
    const form = settings.value,
      previous = JSON.stringify(form.attendantSchedule);
    generatingSchedule.value = true;
    try {
      const result = await api('/settings/generate-attendant-schedule', {
        method: 'POST',
        body: JSON.stringify({ description }),
      });
      if (settings.value !== form || JSON.stringify(form.attendantSchedule) !== previous) {
        scheduleError.value =
          'A agenda foi alterada durante a geração. Gere novamente para evitar perder alterações.';
        return;
      }
      form.attendantSchedule = normalizeAttendantSchedule(result.days);
      form.attendantScheduleEnabled = true;
      scheduleComposerOpen.value = false;
      showToast('success', 'Agenda gerada. Revise os horários e salve as configurações.');
    } catch (e) {
      scheduleError.value = (e as Error).message;
    } finally {
      generatingSchedule.value = false;
    }
  }

  async function loadSettings() {
    let data;
    try {
      data = await api('/settings');
    } catch {
      await new Promise((resolve) => setTimeout(resolve, 400));
      data = await api('/settings');
    }
    data.commandAssume = commandLines(data.commandAssume, '/assumir');
    data.commandClose = commandLines(data.commandClose, '/encerrar');
    data.attendantSchedule = normalizeAttendantSchedule(data.attendantSchedule);
    data.attendantScheduleEnabled = !!data.attendantScheduleEnabled;
    data.uberClientSecret = '';
    data.uberWebhookSecret = '';
    data.storeAddress = {
      street: '',
      number: '',
      complement: '',
      neighborhood: '',
      city: '',
      state: '',
      postalCode: '',
      reference: '',
      ...(data.storeAddress || {}),
    };
    settings.value = data;
    syncNavCache(data);
    await loadSimulation();
  }

  async function saveSettings() {
    if (!settings.value) return;
    scheduleError.value = validateAttendantSchedule(
      settings.value.attendantSchedule,
      settings.value.attendantScheduleEnabled,
    );
    if (scheduleError.value) {
      showToast('error', scheduleError.value);
      return;
    }
    if (
      settings.value.ordersEnabled &&
      !settings.value.orderDeliveryEnabled &&
      !settings.value.orderPickupEnabled
    ) {
      showToast('error', 'Habilite entrega ou retirada para receber pedidos.');
      return;
    }
    const waitingAlertMinutes = Number(settings.value.waitingAlertMinutes);
    const invalidWaitingAlertMinutes =
      !Number.isInteger(waitingAlertMinutes) ||
      waitingAlertMinutes < 1 ||
      waitingAlertMinutes > 1440;
    if (settings.value.waitingAlertEnabled && invalidWaitingAlertMinutes) {
      showToast('error', 'Informe um tempo de espera entre 1 e 1440 minutos.');
      return;
    }
    if (invalidWaitingAlertMinutes) settings.value.waitingAlertMinutes = 15;
    const orderScheduledNotifyMinutes = Number(settings.value.orderScheduledNotifyMinutes);
    const invalidOrderScheduledNotifyMinutes =
      !Number.isInteger(orderScheduledNotifyMinutes) ||
      orderScheduledNotifyMinutes < 1 ||
      orderScheduledNotifyMinutes > 1440;
    if (settings.value.orderScheduledNotifyEnabled && invalidOrderScheduledNotifyMinutes) {
      showToast('error', 'Informe quantos minutos antes do pedido avisar (de 1 a 1440).');
      return;
    }
    if (invalidOrderScheduledNotifyMinutes) settings.value.orderScheduledNotifyMinutes = 60;
    const paymentExpiryMinutes = Number(settings.value.mercadoPagoLinkExpiryMinutes);
    if (
      !Number.isInteger(paymentExpiryMinutes) ||
      paymentExpiryMinutes < 15 ||
      paymentExpiryMinutes > 10080
    ) {
      showToast('error', 'Informe a validade do link entre 15 minutos e 7 dias.');
      return;
    }
    await act(async () => {
      await api('/settings', { method: 'PUT', body: JSON.stringify(settings.value) });
      showToast('success', 'Configurações salvas');
      await loadSettings();
    });
  }

  async function saveAccount(profile: { name: string; login: string; avatar: string }) {
    if (accountSaving.value) return false;
    accountSaving.value = true;
    error.value = '';
    try {
      me.value = await api('/account', { method: 'PUT', body: JSON.stringify(profile) });
      showToast('success', 'Dados da conta atualizados.');
      return true;
    } catch (e) {
      error.value = (e as Error).message;
      return false;
    } finally {
      accountSaving.value = false;
    }
  }

  async function changePassword(currentPassword: string, newPassword: string) {
    if (passwordSaving.value) return false;
    passwordSaving.value = true;
    error.value = '';
    try {
      await api('/account/password', {
        method: 'PUT',
        body: JSON.stringify({ currentPassword, newPassword }),
      });
      showToast('success', 'Senha alterada. Outros dispositivos precisarão entrar novamente.');
      return true;
    } catch (e) {
      error.value = (e as Error).message;
      return false;
    } finally {
      passwordSaving.value = false;
    }
  }

  async function testOpenrouter() {
    if (testingOpenrouter.value) return;
    testingOpenrouter.value = true;
    busy.value = true;
    error.value = '';
    try {
      await api('/settings/test-openrouter', { method: 'POST' });
      showToast('success', 'Configuração OpenRouter verificada');
    } catch (e) {
      error.value = (e as Error).message;
    } finally {
      testingOpenrouter.value = false;
      busy.value = false;
    }
  }

  async function generateMessage(field: SettingsMessageField) {
    if (!settings.value || generatingMessage.value) return;
    messageGenerationErrors.value = { ...messageGenerationErrors.value, [field]: undefined };
    if (!settings.value.aiConfigured) {
      messageGenerationErrors.value = {
        ...messageGenerationErrors.value,
        [field]: 'Configure o OpenRouter no servidor para gerar mensagens.',
      };
      return;
    }
    const form = settings.value,
      previousText = form[field],
      instructions = form.additionalInstructions;
    generatingMessage.value = field;
    try {
      const result = await api('/settings/generate-message', {
        method: 'POST',
        body: JSON.stringify({ field, additionalInstructions: instructions }),
      });
      if (
        settings.value !== form ||
        form[field] !== previousText ||
        form.additionalInstructions !== instructions
      ) {
        messageGenerationErrors.value = {
          ...messageGenerationErrors.value,
          [field]:
            'O campo ou as instruções mudaram durante a geração. Clique novamente para atualizar.',
        };
        return;
      }
      form[field] = result.text;
      showToast('success', 'Mensagem gerada. Revise o texto e salve as configurações.');
    } catch (e) {
      messageGenerationErrors.value = {
        ...messageGenerationErrors.value,
        [field]: (e as Error).message,
      };
    } finally {
      generatingMessage.value = null;
    }
  }

  async function improveFooter() {
    if (!settings.value || improvingFooter.value) return;
    footerImprovementError.value = '';
    if (!settings.value.aiConfigured) {
      footerImprovementError.value = 'Configure o OpenRouter no servidor para melhorar o rodapé.';
      return;
    }
    const form = settings.value,
      currentText = String(form.automaticReplyFooter || ''),
      instructions = String(form.additionalInstructions || '');
    improvingFooter.value = true;
    try {
      const result = await api('/settings/improve-footer', {
        method: 'POST',
        body: JSON.stringify({ currentText, additionalInstructions: instructions }),
      });
      if (
        settings.value !== form ||
        form.automaticReplyFooter !== currentText ||
        form.additionalInstructions !== instructions
      ) {
        footerImprovementError.value =
          'O rodapé ou as instruções mudaram durante a geração. Clique novamente para atualizar.';
        return;
      }
      form.automaticReplyFooter = result.text;
      showToast('success', 'Rodapé melhorado. Revise o texto e salve as configurações.');
    } catch (e) {
      footerImprovementError.value = (e as Error).message;
    } finally {
      improvingFooter.value = false;
    }
  }

  async function loadTopics() {
    const request = ++topicsRequest;
    topicsLoading.value = true;
    try {
      const q = new URLSearchParams();
      if (knowledgeSearch.value) q.set('search', knowledgeSearch.value);
      if (knowledgeCategory.value) q.set('category', knowledgeCategory.value);
      if (knowledgeEnabled.value) q.set('enabled', knowledgeEnabled.value);
      const data = await api('/knowledge' + (q.size ? '?' + q : ''));
      if (request === topicsRequest) topics.value = data;
    } finally {
      if (request === topicsRequest) topicsLoading.value = false;
    }
  }

  async function loadCategories() {
    categoryRows.value = await api('/categories');
  }

  function normalizedCategoryName(value: string) {
    return value
      .trim()
      .replace(/\s+/g, ' ')
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR');
  }

  async function createTopicCategory(name: string) {
    const form = topicForm.value;
    if (!form) return;
    const clean = name.trim().replace(/\s+/g, ' ');
    if (!clean) return;
    let categoryName = categoryRows.value.find(
      (category) => normalizedCategoryName(category.name) === normalizedCategoryName(clean),
    )?.name;
    if (!categoryName) {
      busy.value = true;
      try {
        const created = await api('/categories', {
          method: 'POST',
          body: JSON.stringify({ name: clean }),
        });
        await loadCategories();
        categoryName = created.name;
        showToast('success', `Categoria "${created.name}" criada.`);
      } catch (e) {
        showToast('error', (e as Error).message);
        return;
      } finally {
        busy.value = false;
      }
    }
    if (!categoryName || topicForm.value !== form) return;
    const selected = Array.isArray(form.categories) ? form.categories : [];
    if (
      !selected.some(
        (item: string) => normalizedCategoryName(item) === normalizedCategoryName(categoryName),
      )
    )
      form.categories = [...selected, categoryName];
  }

  async function focusTopicTitle() {
    await nextTick();
    topicTitleInput.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    topicTitleInput.value?.focus({ preventScroll: true });
  }

  function newTopic() {
    selectedSuggestion.value = null;
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    cancelDictation();
    topicForm.value = {
      title: '',
      categories: [],
      alternativeQuestions: [],
      keywords: [],
      answer: '',
      enabled: true,
    };
    void focusTopicTitle();
  }

  function createSuggestedTopic(suggestion: OrderKnowledgeSuggestion) {
    selectedSuggestion.value = null;
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    cancelDictation();
    topicForm.value = {
      title: suggestion.title,
      categories: [...suggestion.categories],
      alternativeQuestions: [...suggestion.questions],
      keywords: [...suggestion.keywords],
      answer: suggestion.answer,
      enabled: true,
    };
    setPage('knowledge');
    void focusTopicTitle();
  }

  function editTopic(t: any) {
    selectedSuggestion.value = null;
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    cancelDictation();
    topicForm.value = {
      ...t,
      categories: Array.isArray(t.categories) ? [...t.categories] : [],
    };
    void focusTopicTitle();
  }

  async function openDraftModal(clear = true) {
    cancelDictation();
    if (clear) {
      draftQuestion.value = '';
      draftNotes.value = '';
    }
    dictationError.value = '';
    draftModalOpen.value = true;
    await nextTick();
    draftQuestionInput.value?.focus();
  }

  function closeDraftModal() {
    if (busy.value) return;
    cancelDictation();
    draftModalOpen.value = false;
  }

  async function saveTopic() {
    await act(async () => {
      const t = topicForm.value;
      const selectedCategories = Array.isArray(t.categories) ? t.categories : [];
      if (!selectedCategories.length)
        throw new Error('Selecione ao menos uma categoria para o tópico.');
      await api(t._id ? `/knowledge/${t._id}` : '/knowledge', {
        method: t._id ? 'PATCH' : 'POST',
        body: JSON.stringify({
          title: t.title,
          categories: selectedCategories,
          alternativeQuestions: t.alternativeQuestions,
          keywords: t.keywords,
          answer: t.answer,
          enabled: t.enabled,
        }),
      });
      if (selectedSuggestion.value) {
        const suggestion = selectedSuggestion.value;
        const run = conversationRun.value;
        conversationSuggestions.value = conversationSuggestions.value.filter(
          (item) => item !== suggestion,
        );
        selectedSuggestion.value = null;
        conversationModalOpen.value = conversationSuggestions.value.length > 0;
        if (run)
          void api(`/knowledge/suggest-from-conversations/${encodeURIComponent(run.id)}/dismiss`, {
            method: 'POST',
            body: JSON.stringify({ title: suggestion.title }),
          }).catch(() =>
            showToast('warning', 'Tópico salvo, mas a sugestão não foi removida da análise.'),
          );
      }
      topicForm.value = null;
      await loadTopics();
      showToast('success', t._id ? 'Tópico atualizado.' : 'Tópico criado.');
    });
  }

  async function deleteTopic(t: any) {
    const confirmed = await askConfirm({
      title: 'Excluir tópico',
      message: `Excluir o tópico “${t.title}”? Essa ação não pode ser desfeita.`,
      confirmLabel: 'Excluir tópico',
      danger: true,
    });
    if (!confirmed) return;
    await act(async () => {
      await api(`/knowledge/${t._id}`, { method: 'DELETE' });
      await loadTopics();
      showToast('success', 'Tópico excluído.');
    });
  }

  async function generateDraft() {
    await act(async () => {
      const { category, ...draftTopic } = await api('/knowledge/generate-draft', {
        method: 'POST',
        body: JSON.stringify({ question: draftQuestion.value, notes: draftNotes.value }),
      });
      topicForm.value = {
        ...draftTopic,
        categories: categories.value.includes(category) ? [category] : [],
        enabled: true,
      };
      draftQuestion.value = '';
      draftNotes.value = '';
      draftModalOpen.value = false;
      const hasAnswer = !!String(draftTopic.answer || '').trim();
      showToast(
        hasAnswer ? 'success' : 'info',
        hasAnswer
          ? 'Rascunho gerado. Revise e salve para publicar.'
          : 'Rascunho gerado. Complete as informações verificadas antes de salvar.',
      );
      await focusTopicTitle();
    });
  }

  async function improveTopicAnswer() {
    const form = topicForm.value;
    if (!form || improvingTopicAnswer.value) return;
    const text = String(form.answer || '').trim();
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    if (!text) {
      topicAnswerImprovementError.value =
        'Digite ou dite as informações verificadas antes de melhorar.';
      return;
    }
    if (!settings.value?.aiConfigured) {
      topicAnswerImprovementError.value = 'Configure a IA no servidor para melhorar o texto.';
      return;
    }
    cancelDictation();
    const title = String(form.title || '').trim();
    const question = Array.isArray(form.alternativeQuestions)
      ? String(form.alternativeQuestions[0] || '').trim()
      : '';
    improvingTopicAnswer.value = true;
    try {
      const result = await api('/knowledge/improve-answer', {
        method: 'POST',
        body: JSON.stringify({ text, title, question }),
      });
      if (topicForm.value !== form || String(form.answer || '').trim() !== text) {
        topicAnswerImprovementError.value =
          'O texto mudou durante a melhoria. Clique novamente para atualizar.';
        return;
      }
      form.answer = result.text;
      showToast('success', 'Informações melhoradas. Revise o texto e salve o tópico.');
    } catch (e) {
      topicAnswerImprovementError.value = (e as Error).message;
    } finally {
      improvingTopicAnswer.value = false;
    }
  }

  function stopConversationPolling() {
    if (conversationPollTimer) clearInterval(conversationPollTimer);
    conversationPollTimer = undefined;
  }

  function applyConversationRun(run: KnowledgeRun | null) {
    conversationRun.value = run;
    conversationSuggestions.value = run?.status === 'completed' ? run.suggestions || [] : [];
    if (run?.from && run?.to) {
      conversationFrom.value = run.from;
      conversationTo.value = run.to;
    }
    if (run && (run.status === 'queued' || run.status === 'running')) startConversationPolling();
    else stopConversationPolling();
  }

  function startConversationPolling() {
    stopConversationPolling();
    conversationPollTimer = setInterval(() => void refreshConversationRun(), 4000);
  }

  async function refreshConversationRun() {
    const current = conversationRun.value;
    if (!current || (current.status !== 'queued' && current.status !== 'running')) {
      stopConversationPolling();
      return;
    }
    const token = ++conversationRunRequest;
    try {
      const data = await api(
        `/knowledge/suggest-from-conversations/${encodeURIComponent(current.id)}`,
      );
      if (token !== conversationRunRequest) return;
      applyConversationRun(data.run);
    } catch (e) {
      if (String((e as Error).message).includes('não encontrada')) {
        stopConversationPolling();
        conversationRun.value = null;
        conversationSuggestions.value = [];
        conversationError.value = (e as Error).message;
      }
      // Outros erros mantêm o polling: a notificação/WebSocket também atualizam a tela.
    }
  }

  async function loadLatestConversationRun() {
    const token = ++conversationRunRequest;
    conversationRunLoading.value = true;
    conversationError.value = '';
    try {
      const data = await api('/knowledge/suggest-from-conversations/latest');
      if (token !== conversationRunRequest) return;
      applyConversationRun(data.run || null);
    } catch (e) {
      if (token === conversationRunRequest) conversationError.value = (e as Error).message;
    } finally {
      if (token === conversationRunRequest) conversationRunLoading.value = false;
    }
  }

  async function openConversationRun(runId: string) {
    if (!runId) {
      await openConversationModal();
      return;
    }
    setPage('knowledge');
    conversationModalOpen.value = true;
    conversationError.value = '';
    const token = ++conversationRunRequest;
    conversationRunLoading.value = true;
    try {
      const data = await api(`/knowledge/suggest-from-conversations/${encodeURIComponent(runId)}`);
      if (token !== conversationRunRequest) return;
      applyConversationRun(data.run);
    } catch (e) {
      if (token !== conversationRunRequest) return;
      conversationRun.value = null;
      conversationSuggestions.value = [];
      conversationError.value = (e as Error).message;
    } finally {
      if (token === conversationRunRequest) conversationRunLoading.value = false;
    }
  }

  async function openConversationModal() {
    conversationModalOpen.value = true;
    conversationError.value = '';
    if (conversationRun.value && conversationRunActive.value) {
      startConversationPolling();
      return;
    }
    await loadLatestConversationRun();
  }

  function closeConversationModal() {
    // A análise continua em segundo plano e notifica quando terminar.
    conversationModalOpen.value = false;
  }

  function setConversationPeriodPreset(preset: '7' | '30' | '90' | 'all' | 'custom') {
    conversationPeriodPreset.value = preset;
    if (preset === 'custom') return;
    if (preset === 'all') {
      conversationFrom.value = '2000-01-01';
      conversationTo.value = localTodayDateOnly();
      return;
    }
    conversationTo.value = localTodayDateOnly();
    conversationFrom.value = dateOnlyDaysAgo(Number(preset));
  }

  function markConversationPeriodCustom() {
    conversationPeriodPreset.value = 'custom';
  }

  function startNewConversationAnalysis(resetPeriod = true) {
    stopConversationPolling();
    conversationRun.value = null;
    conversationSuggestions.value = [];
    conversationError.value = '';
    if (resetPeriod) {
      conversationPeriodPreset.value = '30';
      conversationTo.value = localTodayDateOnly();
      conversationFrom.value = dateOnlyDaysAgo(30);
    }
  }

  function retryConversationAnalysis() {
    startNewConversationAnalysis(false);
  }

  async function startConversationAnalysis() {
    if (conversationStarting.value) return;
    if (!validConversationPeriod.value) {
      conversationError.value = 'Informe um período válido para analisar as conversas.';
      return;
    }
    if (session.value?.status !== 'WORKING') {
      conversationError.value = 'Conecte o WhatsApp para analisar as conversas.';
      return;
    }
    if (!settings.value?.aiConfigured) {
      conversationError.value = 'Configure a IA no servidor para analisar as conversas.';
      return;
    }
    const token = ++conversationRunRequest;
    conversationStarting.value = true;
    conversationError.value = '';
    try {
      const data = await api('/knowledge/suggest-from-conversations', {
        method: 'POST',
        body: JSON.stringify({ from: conversationFrom.value, to: conversationTo.value }),
      });
      if (token !== conversationRunRequest) return;
      applyConversationRun(data.run);
      showToast(
        'info',
        data.existing
          ? 'Já existe uma análise em andamento. Você será avisado quando terminar.'
          : 'Análise iniciada. Você será avisado quando terminar.',
      );
    } catch (e) {
      if (token === conversationRunRequest) conversationError.value = (e as Error).message;
    } finally {
      if (token === conversationRunRequest) conversationStarting.value = false;
    }
  }

  function removeSuggestion(item: TopicSuggestion) {
    const before = conversationSuggestions.value.length;
    conversationSuggestions.value = conversationSuggestions.value.filter(
      (suggestion) => suggestion !== item,
    );
    if (conversationSuggestions.value.length >= before) return;
    const run = conversationRun.value;
    if (run)
      void api(`/knowledge/suggest-from-conversations/${encodeURIComponent(run.id)}/dismiss`, {
        method: 'POST',
        body: JSON.stringify({ title: item.title }),
      }).catch(() => showToast('warning', 'Não foi possível salvar a remoção da sugestão.'));
    showToast('info', 'Sugestão removida da lista.');
  }

  function reviewSuggestion(item: TopicSuggestion) {
    selectedSuggestion.value = item;
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    cancelDictation();
    topicForm.value = {
      title: item.title,
      categories: categories.value.includes(item.category) ? [item.category] : [],
      alternativeQuestions: [...item.alternativeQuestions],
      keywords: [...item.keywords],
      answer: item.answer,
      enabled: true,
    };
    conversationModalOpen.value = false;
    void focusTopicTitle();
  }

  function cancelTopic() {
    topicForm.value = null;
    topicAnswerImprovementError.value = '';
    dictationError.value = '';
    cancelDictation();
    if (selectedSuggestion.value) {
      selectedSuggestion.value = null;
      conversationModalOpen.value = true;
    }
  }

  function connectWs() {
    // O modo demonstração não tem servidor WebSocket: os dados vêm do mock local.
    if (DEMO_MODE) return;
    ws?.close();
    ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/ws`);
    ws.onmessage = (e) => {
      const msg = JSON.parse(e.data);
      if (msg.event === 'session.status') {
        const status = String(msg.data.status || 'UNAVAILABLE');
        session.value = { ...session.value, status, connectedNumber: null };
        if (status !== 'SCAN_QR_CODE') clearQr();
        if (status === 'SCAN_QR_CODE' && page.value === 'settings' && pairingMode.value === 'qr')
          void loadQr();
        if (status === 'WORKING') {
          qrMessage.value = '';
          void refreshWhatsappStatus();
        }
        void loadChats().catch(() => {});
        return;
      }
      if (msg.event === 'notification.created') {
        const raw = msg.data || {};
        const item = {
          id: String(raw._id || raw.id || ''),
          kind: raw.kind || 'handoff',
          title: raw.title || 'Atendimento solicitado',
          body: raw.body || '',
          chatId: raw.chatId || '',
          link: raw.link || '',
          readAt: raw.readAt || null,
          createdAt: raw.createdAt || new Date().toISOString(),
        };
        if (item.id && !notifications.value.some((entry) => entry.id === item.id)) {
          notifications.value = [item, ...notifications.value].slice(0, 30);
          unreadNotifications.value++;
        }
        return;
      }
      if (msg.event === 'knowledge.analysis.updated') {
        const raw = msg.data || {};
        const current = conversationRun.value;
        if (!current || current.id === String(raw.id)) applyConversationRun(raw);
        return;
      }
      if (msg.event === 'delivery.updated') {
        if (page.value === 'deliveries') loadDeliveries().catch(() => {});
        if (page.value === 'orders') loadOrders().catch(() => {});
        scheduleHomeRefresh();
        return;
      }
      if (msg.event === 'payment.updated') {
        window.dispatchEvent(new CustomEvent('atendia:payments-changed'));
        if (page.value === 'orders') loadOrders().catch(() => {});
        if (page.value === 'deliveries') loadDeliveries().catch(() => {});
        scheduleHomeRefresh();
        return;
      }
      if (
        msg.event === 'order.created' ||
        msg.event === 'order.updated' ||
        msg.event === 'order.deleted'
      ) {
        if (page.value === 'orders') loadOrders().catch(() => {});
        if (page.value === 'deliveries') loadDeliveries().catch(() => {});
        if (msg.event === 'order.deleted') loadChats().catch(() => {});
        scheduleHomeRefresh();
        return;
      }
      if (msg.event === 'simulation.updated') {
        clearTimeout(simulationTimer);
        simulationTimer = setTimeout(() => {
          refreshSimulation().catch(() => {});
        }, 350);
        return;
      }
      if (
        ['conversation.updated', 'conversation.new-message', 'handoff.requested'].includes(
          msg.event,
        )
      ) {
        clearTimeout(refreshTimer);
        refreshTimer = setTimeout(() => {
          loadChats().catch(() => {});
          if (selected.value && msg.data.chatId === selected.value.chatId)
            loadMessages().catch(() => {});
        }, 350);
        scheduleHomeRefresh();
        if (msg.event === 'handoff.requested') {
          handoffCount.value++;
          const isOrder = msg.data?.kind === 'order';
          showToast(
            isOrder ? 'info' : 'warning',
            isOrder
              ? 'Novo pedido aguardando confirmação.'
              : 'Uma conversa solicitou atendimento humano.',
          );
        }
      }
    };
    ws.onclose = () => {
      if (me.value) setTimeout(connectWs, 4000);
    };
  }

  function startStatusTimer() {
    if (statusTimer) clearInterval(statusTimer);
    statusTimer = setInterval(() => {
      if (me.value && online.value) void refreshWhatsappStatus();
    }, 15000);
  }

  const onOnline = () => {
      online.value = true;
      if (me.value) void refreshWhatsappStatus();
    },
    onOffline = () => (online.value = false);

  const onVisible = () => {
    if (document.visibilityState === 'visible' && me.value && online.value)
      void refreshWhatsappStatus();
  };

  const onPageHistory = () => {
    const value = pageFromHash();
    if (page.value !== value) {
      if (me.value) setPage(value, false);
      else page.value = value;
    }
  };

  onMounted(async () => {
    pendingTarget = consumeNotificationTargetFromUrl();
    if ('serviceWorker' in navigator)
      navigator.serviceWorker.addEventListener('message', onServiceWorkerMessage);
    themeMedia.addEventListener('change', onSystemThemeChange);
    syncViewportHeight();
    window.visualViewport?.addEventListener('resize', syncViewportHeight);
    window.visualViewport?.addEventListener('scroll', syncViewportHeight);
    window.addEventListener('resize', syncViewportHeight);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('popstate', onPageHistory);
    window.addEventListener('hashchange', onPageHistory);
    document.addEventListener('visibilitychange', onVisible);
    if (!localStorage.getItem(authHintKey)) return;
    try {
      me.value = await api('/auth/me');
    } catch {
      localStorage.removeItem(authHintKey);
      return;
    }
    if (openingInstalledPwa()) showHomeOnEntry();
    await load();
    connectWs();
    startStatusTimer();
    await flushPendingTarget();
  });

  onUnmounted(() => {
    if ('serviceWorker' in navigator)
      navigator.serviceWorker.removeEventListener('message', onServiceWorkerMessage);
    themeMedia.removeEventListener('change', onSystemThemeChange);
    window.visualViewport?.removeEventListener('resize', syncViewportHeight);
    window.visualViewport?.removeEventListener('scroll', syncViewportHeight);
    window.removeEventListener('resize', syncViewportHeight);
    clearToasts();
    cancelDictation();
    conversationRunRequest++;
    stopConversationPolling();
    ws?.close();
    clearQr();
    if (statusTimer) clearInterval(statusTimer);
    clearTimeout(searchTimer);
    clearTimeout(knowledgeTimer);
    clearTimeout(refreshTimer);
    clearTimeout(simulationTimer);
    window.removeEventListener('online', onOnline);
    window.removeEventListener('offline', onOffline);
    window.removeEventListener('popstate', onPageHistory);
    window.removeEventListener('hashchange', onPageHistory);
    document.removeEventListener('visibilitychange', onVisible);
  });

  const sortedMessages = computed(() =>
    [...messages.value].sort((a, b) => (a.timestamp || 0) - (b.timestamp || 0)),
  );

  const stateLabel = (state: string) =>
    (({ AI: 'IA', WAITING_HUMAN: 'Solicitou atendente', HUMAN: 'Humano' }) as any)[state] || state;

  function conversationStatus(chat: Chat) {
    if (chat.conversation.state === 'HUMAN')
      return chat.conversation.assignedTo === 'external_phone'
        ? 'Em atendimento humano · celular'
        : 'Em atendimento humano · painel';
    if (chat.conversation.state === 'WAITING_HUMAN') return 'Aguardando atendente';
    return 'Conversando com IA';
  }

  const stamp = (ts?: number) =>
    ts
      ? new Date(ts * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })
      : '';

  const failedPictures = ref<Set<string>>(new Set());

  function avatarSrc(chat: Chat) {
    const value = chat.picture;
    if (!value || failedPictures.value.has(value)) return '';
    try {
      const url = new URL(value);
      return url.protocol === 'https:' ? url.href : '';
    } catch {
      return '';
    }
  }

  function avatarInitials(chat: Chat) {
    const name = (chat.name || chat.pushname || '').trim();
    if (!name) return '';
    return name
      .split(/\s+/)
      .slice(0, 2)
      .map((part) => part[0])
      .join('')
      .toLocaleUpperCase('pt-BR');
  }

  function avatarTone(chat: Chat) {
    return [...chat.chatId].reduce((sum, char) => sum + char.charCodeAt(0), 0) % 4;
  }

  function markPictureFailed(url: string) {
    failedPictures.value = new Set([...failedPictures.value, url]);
  }
  return {
    attendantDayNames,
    humanMessageFields,
    generatingMessage,
    messageGenerationErrors,
    improvingFooter,
    footerImprovementError,
    improvingTopicAnswer,
    topicAnswerImprovementError,
    testingOpenrouter,
    scheduleComposerOpen,
    schedulePrompt,
    generatingSchedule,
    scheduleError,
    SpeechRecognitionClass,
    dictationField,
    dictationStopping,
    dictationError,
    toggleDictation,
    composerInput,
    viewportHeight,
    viewportOffsetTop,
    themeMode,
    resolvedTheme,
    setThemeMode,
    me,
    page,
    settingsSection,
    login,
    password,
    showPassword,
    error,
    busy,
    chatsLoading,
    messagesLoading,
    topicsLoading,
    statusRefreshing,
    signingOut,
    selected,
    messages,
    messagesViewport,
    editor,
    search,
    filter,
    cursor,
    msgCursor,
    settings,
    navOrdersEnabled,
    navDeliveryEnabled,
    navPaymentsEnabled,
    accountSaving,
    passwordSaving,
    session,
    lastSessionCheckAt,
    qr,
    pairingMode,
    pairingPhone,
    pairingCode,
    pairingError,
    topics,
    topicForm,
    categoryRows,
    knowledgeSearch,
    knowledgeCategory,
    knowledgeEnabled,
    handoffCount,
    draftQuestion,
    draftNotes,
    resolvingMessageId,
    draftModalOpen,
    draftQuestionInput,
    topicTitleInput,
    menuOpen,
    qrLoading,
    qrMessage,
    online,
    conversationModalOpen,
    conversationSuggestions,
    conversationRun,
    conversationRunLoading,
    conversationStarting,
    conversationError,
    conversationFrom,
    conversationTo,
    conversationPeriodPreset,
    conversationRunActive,
    conversationView,
    selectedSuggestion,
    validConversationPeriod,
    toasts,
    showToast,
    dismissToast,
    notificationsSupported,
    pushPermission,
    pushServerEnabled,
    pushSubscribed,
    pushBusy,
    pushTesting,
    pushError,
    notificationSupportReason,
    notifications,
    unreadNotifications,
    notificationsOpen,
    notificationsLoading,
    loadNotifications,
    toggleNotifications,
    closeNotifications,
    markNotificationRead,
    markAllNotificationsRead,
    clearNotifications,
    openNotification,
    enableNotifications,
    disableNotifications,
    sendTestNotification,
    openChatById,
    categories,
    orders,
    ordersLoading,
    ordersError,
    ordersStatus,
    deliveries,
    deliveriesLoading,
    deliveriesError,
    deliveriesSearch,
    deliveriesStatusFilter,
    deliveryProviders,
    standaloneDeliveries,
    standaloneRefreshingId,
    loadDeliveries,
    homeOverview,
    homeLoading,
    homeError,
    loadHomeOverview,
    results,
    resultsLoading,
    resultsError,
    resultsPeriod,
    loadResults,
    setResultsPeriod,
    openWaitingConversations,
    openOrdersToReview,
    openOrders,
    openDeliveries,
    openDeliverySearch,
    refreshStandaloneDelivery,
    cancelStandaloneDelivery,
    deleteStandaloneDelivery,
    cancelOrderDelivery,
    searchAddresses,
    quoteStandaloneDelivery,
    createStandaloneDelivery,
    ordersSearch,
    ordersCursor,
    orderSavingId,
    loadOrders,
    scheduleOrderSearch,
    setOrdersStatus,
    openOrderChat,
    openOrderSearch,
    confirmOrder,
    cancelOrder,
    completeOrder,
    deleteOrder,
    quoteOrder,
    confirmPayment,
    requestDelivery,
    refreshDelivery,
    updateOrder,
    formatWhatsappPhone,
    whatsappState,
    whatsappSidebarLabel,
    connectedPhone,
    onPairingPhoneInput,
    simulation,
    simulationRole,
    simulationImage,
    simulationImageInput,
    chooseSimulationImage,
    clearSimulationImage,
    simulationNeedsRetry,
    visibleChats,
    setPage,
    scheduleChatSearch,
    scheduleKnowledgeSearch,
    sessionLabel,
    signIn,
    signOut,
    load,
    loadChats,
    selectChat,
    loadMessages,
    onComposerKeydown,
    send,
    changeSimulationState,
    retrySimulation,
    clearSimulation,
    changeState,
    stateDialog,
    confirmDialog,
    answerConfirm,
    requestStateChange,
    closeStateDialog,
    confirmStateChange,
    suggestReply,
    fromMessage,
    refreshWhatsappStatus,
    connectWhatsapp,
    loadQr,
    requestPairingCode,
    choosePairingMode,
    disconnectWhatsapp,
    addAttendantInterval,
    generateAttendantSchedule,
    saveSettings,
    saveAccount,
    changePassword,
    testOpenrouter,
    generateMessage,
    improveFooter,
    loadTopics,
    createTopicCategory,
    newTopic,
    createSuggestedTopic,
    editTopic,
    openDraftModal,
    closeDraftModal,
    saveTopic,
    deleteTopic,
    generateDraft,
    improveTopicAnswer,
    openConversationModal,
    closeConversationModal,
    startConversationAnalysis,
    startNewConversationAnalysis,
    retryConversationAnalysis,
    setConversationPeriodPreset,
    markConversationPeriodCustom,
    removeSuggestion,
    reviewSuggestion,
    cancelTopic,
    sortedMessages,
    stateLabel,
    conversationStatus,
    stamp,
    avatarSrc,
    avatarInitials,
    avatarTone,
    markPictureFailed,
  };
}

export type AppController = ReturnType<typeof useAppController>;
