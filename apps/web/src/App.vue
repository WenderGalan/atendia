<script setup lang="ts">
import { ref, computed, nextTick, onMounted, onUnmounted, watch } from 'vue';
import {
  House,
  MessageCircle,
  MessageSquareText,
  BookOpen,
  Tags,
  Settings as SettingsIcon,
  LogOut,
  LogIn,
  Search,
  Send,
  ArrowLeft,
  UserRound,
  RefreshCw,
  Wifi,
  Sparkles,
  Bot,
  Plus,
  Check,
  Menu,
  X,
  Eye,
  EyeOff,
  LockKeyhole,
  ChevronDown,
  History,
  Pencil,
  Trash2,
  FlaskConical,
  Link2,
  Unplug,
  Hand,
  CheckCircle2,
  BellRing,
  ListFilter,
  Mic,
  Square,
  ImagePlus,
  TriangleAlert,
  Info,
} from 'lucide-vue-next';
import { quickReplies } from './constants/quickReplies';
import DashboardHome from './DashboardHome.vue';
import InstallPrompt from './InstallPrompt.vue';
type Chat = {
  chatId: string;
  simulation?: boolean;
  name?: string;
  pushname?: string;
  picture?: string | null;
  lastMessage?: { body?: string; timestamp?: number };
  conversation: { state: string; handoffReason?: string; assignedTo?: string };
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
};
type TopicSuggestion = {
  title: string;
  category: string;
  alternativeQuestions: string[];
  keywords: string[];
  answer: string;
  source: {
    chatId: string;
    name: string;
    question: string;
    answer: string;
    questionMessageId?: string;
    answerMessageId?: string;
  };
};
type Category = { _id: string; name: string; enabled?: boolean };
type SettingsMessageField =
  | 'unavailableMessage'
  | 'handoffMessage'
  | 'assumeMessage'
  | 'closeMessage'
  | 'inactivityWarningMessage'
  | 'inactivityClosingMessage';
type AttendantInterval = { start: string; end: string };
type AttendantDay = { day: number; intervals: AttendantInterval[] };
const attendantDayNames = [
  'Domingo',
  'Segunda-feira',
  'Terça-feira',
  'Quarta-feira',
  'Quinta-feira',
  'Sexta-feira',
  'Sábado',
];
const orderedAttendantDays = [1, 2, 3, 4, 5, 6, 0];
const emptyAttendantSchedule = (): AttendantDay[] =>
  orderedAttendantDays.map((day) => ({ day, intervals: [] }));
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
const scheduleComposerOpen = ref(false),
  schedulePrompt = ref(''),
  generatingSchedule = ref(false),
  scheduleError = ref('');
type DictationField = 'question' | 'notes';
type SpeechResult = { isFinal: boolean; [index: number]: { transcript: string } };
type BrowserSpeechRecognition = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((event: { resultIndex: number; results: ArrayLike<SpeechResult> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type SpeechWindow = Window & {
  SpeechRecognition?: new () => BrowserSpeechRecognition;
  webkitSpeechRecognition?: new () => BrowserSpeechRecognition;
};
const speechWindow = window as SpeechWindow;
const SpeechRecognitionClass =
  speechWindow.SpeechRecognition || speechWindow.webkitSpeechRecognition;
const dictationField = ref<DictationField | null>(null),
  dictationStopping = ref(false),
  dictationError = ref('');
let dictation: BrowserSpeechRecognition | null = null;
function cancelDictation() {
  const current = dictation;
  dictation = null;
  dictationField.value = null;
  dictationStopping.value = false;
  current?.abort();
}
function toggleDictation(field: DictationField) {
  if (dictation) {
    if (dictationField.value === field && !dictationStopping.value) {
      dictationStopping.value = true;
      dictation.stop();
    }
    return;
  }
  dictationError.value = '';
  if (!SpeechRecognitionClass) {
    dictationError.value = 'O ditado não está disponível neste navegador.';
    return;
  }
  const current = new SpeechRecognitionClass();
  current.lang = 'pt-BR';
  current.continuous = true;
  current.interimResults = false;
  current.onresult = (event) => {
    if (dictation !== current) return;
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result.isFinal) continue;
      const transcript = result[0]?.transcript.trim();
      if (!transcript) continue;
      const value = field === 'question' ? draftQuestion : draftNotes;
      const maxLength = field === 'question' ? 500 : 3000;
      value.value = (value.value.trimEnd() + (value.value.trim() ? ' ' : '') + transcript).slice(
        0,
        maxLength,
      );
    }
  };
  current.onerror = (event) => {
    if (dictation !== current) return;
    dictationError.value =
      (
        {
          'not-allowed': 'Permita o acesso ao microfone no navegador para usar o ditado.',
          'audio-capture': 'Não foi possível acessar o microfone.',
          network: 'O serviço de reconhecimento de fala está indisponível.',
        } as Record<string, string>
      )[event.error] || 'Não foi possível reconhecer a fala. Tente novamente.';
  };
  current.onend = () => {
    if (dictation !== current) return;
    dictation = null;
    dictationField.value = null;
    dictationStopping.value = false;
  };
  dictation = current;
  dictationField.value = field;
  try {
    current.start();
  } catch {
    dictation = null;
    dictationField.value = null;
    dictationError.value =
      'Não foi possível iniciar o ditado. Verifique o microfone e tente novamente.';
  }
}
type Page = 'home' | 'inbox' | 'knowledge' | 'categories' | 'settings';
function pageFromHash(): Page {
  const value = window.location.hash.slice(1);
  return value === 'inbox' ||
    value === 'knowledge' ||
    value === 'categories' ||
    value === 'settings'
    ? value
    : 'home';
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
const composerInput = ref<HTMLTextAreaElement | null>(null);
const viewportHeight = ref(0),
  viewportOffsetTop = ref(0);
function syncViewportHeight() {
  viewportHeight.value = Math.round(window.visualViewport?.height ?? window.innerHeight);
  viewportOffsetTop.value = Math.round(window.visualViewport?.offsetTop ?? 0);
}
const me = ref<any>(null),
  page = ref<Page>(pageFromHash()),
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
  session = ref<any>(null),
  qr = ref(''),
  pairingMode = ref<'qr' | 'code'>('qr'),
  pairingPhone = ref(''),
  pairingCode = ref(''),
  pairingError = ref(''),
  topics = ref<any[]>([]),
  topicForm = ref<any>(null),
  categoryRows = ref<Category[]>([]),
  categoryForm = ref<{ _id?: string; name: string; enabled: boolean } | null>(null),
  categorySearch = ref(''),
  categoryNameInput = ref<HTMLInputElement | null>(null),
  knowledgeSearch = ref(''),
  knowledgeCategory = ref(''),
  knowledgeEnabled = ref(''),
  handoffCount = ref(0),
  draftQuestion = ref(''),
  draftNotes = ref(''),
  draftModalOpen = ref(false),
  draftQuestionInput = ref<HTMLTextAreaElement | null>(null),
  topicTitleInput = ref<HTMLInputElement | null>(null),
  menuOpen = ref(false),
  qrLoading = ref(false),
  qrMessage = ref(''),
  online = ref(navigator.onLine);
let ws: WebSocket | undefined;
let statusTimer: ReturnType<typeof setInterval> | undefined;
let lastQrAt = 0;
let searchTimer: ReturnType<typeof setTimeout> | undefined;
let knowledgeTimer: ReturnType<typeof setTimeout> | undefined;
let refreshTimer: ReturnType<typeof setTimeout> | undefined;
const conversationModalOpen = ref(false),
  conversationSuggestions = ref<TopicSuggestion[]>([]),
  conversationLoading = ref(false),
  conversationError = ref(''),
  conversationScanned = ref(false),
  conversationWarning = ref(''),
  conversationCount = ref(20),
  conversationRequestedCount = ref(20),
  conversationScannedCount = ref<number | null>(null),
  selectedSuggestion = ref<TopicSuggestion | null>(null);
let conversationRequest: AbortController | undefined;
const validConversationCount = computed(
  () =>
    Number.isInteger(Number(conversationCount.value)) &&
    Number(conversationCount.value) >= 1 &&
    Number(conversationCount.value) <= 100,
);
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
const visibleCategories = computed(() => {
  const query = categorySearch.value
    .trim()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('pt-BR');
  return categoryRows.value.filter((category) =>
    category.name
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('pt-BR')
      .includes(query),
  );
});
const whatsappState = computed(() =>
  !online.value || !session.value || session.value.status === 'UNAVAILABLE'
    ? 'unknown'
    : session.value.status === 'WORKING'
      ? 'connected'
      : ['SCAN_QR_CODE', 'STARTING', 'PASSKEY_REQUIRED', 'PASSKEY_CONFIRMATION_REQUIRED'].includes(
            session.value.status,
          )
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
  return prefix + (local.length > split ? `${local.slice(0, split)}-${local.slice(split)}` : local);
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
    throw new Error(
      r.status === 429
        ? 'Muitas solicitações. Aguarde alguns segundos.'
        : body.error || `Erro ${r.status}`,
    );
  }
  return r.headers.get('content-type')?.includes('application/json') ? r.json() : r;
}
function setPage(value: Page, updateUrl = true) {
  page.value = value;
  if (updateUrl && window.location.hash !== `#${value}`)
    window.history.pushState(null, '', `#${value}`);
  menuOpen.value = false;
  if (value === 'inbox') handoffCount.value = 0;
  if (value === 'settings') refreshWhatsappStatus().catch(() => {});
  if (value === 'categories' || value === 'knowledge')
    loadCategories().catch((e) => (error.value = e.message));
  if (value === 'knowledge') loadTopics().catch((e) => (error.value = e.message));
}
function scheduleChatSearch() {
  clearTimeout(searchTimer);
  searchTimer = setTimeout(() => loadChats().catch((e) => (error.value = e.message)), 500);
}
function scheduleKnowledgeSearch() {
  clearTimeout(knowledgeTimer);
  knowledgeTimer = setTimeout(() => loadTopics().catch((e) => (error.value = e.message)), 500);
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
async function signIn() {
  await act(async () => {
    me.value = await api('/auth/login', {
      method: 'POST',
      body: JSON.stringify({ login: login.value, password: password.value }),
    });
    localStorage.setItem(authHintKey, '1');
    password.value = '';
    if (installedPwa()) showHomeOnEntry();
    await load();
    connectWs();
    startStatusTimer();
  });
}
async function signOut() {
  clearToasts();
  cancelDictation();
  await api('/auth/logout', { method: 'POST' });
  conversationRequest?.abort();
  conversationRequest = undefined;
  conversationModalOpen.value = false;
  conversationSuggestions.value = [];
  conversationScanned.value = false;
  conversationLoading.value = false;
  conversationError.value = '';
  conversationWarning.value = '';
  conversationCount.value = 20;
  conversationScannedCount.value = null;
  selectedSuggestion.value = null;
  ws?.close();
  clearQr();
  if (statusTimer) clearInterval(statusTimer);
  statusTimer = undefined;
  localStorage.removeItem(authHintKey);
  me.value = null;
  selected.value = null;
  settings.value = null;
  simulation.value = null;
  clearSimulationImage();
  chats.value = [];
  messages.value = [];
  editor.value = '';
  categoryRows.value = [];
  categoryForm.value = null;
  menuOpen.value = false;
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
  if (failed?.status === 'rejected') error.value = String(failed.reason?.message || failed.reason);
}
async function loadChats(more = false) {
  if (session.value?.status !== 'WORKING') {
    chats.value = [];
    cursor.value = null;
    return;
  }
  const q = new URLSearchParams({ cursor: String(more ? cursor.value || 0 : 0) });
  if (search.value) q.set('search', search.value);
  if (filter.value) q.set('state', filter.value);
  const data = await api('/conversations?' + q);
  chats.value = more ? [...chats.value, ...data.items] : data.items;
  cursor.value = data.nextCursor;
  if (selected.value)
    selected.value = chats.value.find((c) => c.chatId === selected.value?.chatId) || selected.value;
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
  if (selected.value?.simulation) simulation.value = data;
  if (selected.value?.chatId !== chatId) return;
  messages.value = more ? [...messages.value, ...data.items] : data.items;
  msgCursor.value = data.nextCursor;
  await nextTick();
  const current = messagesViewport.value;
  if (!current) return;
  if (more) current.scrollTop = current.scrollHeight - previousHeight + previousTop;
  else if (openAtLatest || nearBottom) current.scrollTop = current.scrollHeight;
}
function onComposerKeydown(event: KeyboardEvent) {
  if (event.key !== 'Enter' || event.isComposing || event.shiftKey || event.altKey || event.metaKey)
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
    showToast('success', 'Simulação limpa.');
  });
}
async function changeState(action: 'takeover' | 'close') {
  if (!selected.value) return;
  await act(async () => {
    const result = await api(
      `/conversations/${encodeURIComponent(selected.value!.chatId)}/${action}`,
      { method: 'POST' },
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
function fromMessage(m: Msg) {
  setPage('knowledge');
  draftQuestion.value = m.body || '';
  draftNotes.value = '';
  openDraftModal(false);
}
async function loadSession() {
  session.value = await api('/whatsapp/session');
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
function normalizeAttendantSchedule(value: unknown): AttendantDay[] {
  const days = Array.isArray(value) ? value : [];
  return emptyAttendantSchedule().map((item) => {
    const saved = days.find((day) => day?.day === item.day);
    return {
      day: item.day,
      intervals: Array.isArray(saved?.intervals)
        ? saved.intervals.map((slot: any) => ({
            start: String(slot.start || ''),
            end: String(slot.end || ''),
          }))
        : [],
    };
  });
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
function validateAttendantSchedule(days: AttendantDay[]): string {
  if (days.length !== 7 || new Set(days.map((day) => day.day)).size !== 7)
    return 'Informe todos os dias da semana.';
  const periods: { start: number; end: number }[] = [];
  for (const day of days) {
    if (day.intervals.length > 4)
      return `Use no máximo quatro intervalos em ${attendantDayNames[day.day]}.`;
    for (const slot of day.intervals) {
      if (
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.start) ||
        !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(slot.end)
      )
        return `Confira os horários de ${attendantDayNames[day.day]}.`;
      const minutes = (text: string) => Number(text.slice(0, 2)) * 60 + Number(text.slice(3));
      if (slot.start === slot.end)
        return `O início e o fim devem ser diferentes em ${attendantDayNames[day.day]}.`;
      const start = day.day * 1440 + minutes(slot.start);
      let end = day.day * 1440 + minutes(slot.end);
      if (end < start) end += 1440;
      periods.push({ start, end });
    }
  }
  const repeated = [
    ...periods,
    ...periods.map((period) => ({ start: period.start + 10080, end: period.end + 10080 })),
  ];
  for (let i = 0; i < periods.length; i++)
    for (let j = i + 1; j < repeated.length; j++)
      if (periods[i].start < repeated[j].end && repeated[j].start < periods[i].end)
        return 'Há horários sobrepostos. Ajuste os intervalos antes de salvar.';
  if (settings.value?.attendantScheduleEnabled && !periods.length)
    return 'Adicione ao menos um intervalo de atendimento.';
  return '';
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
  const data = await api('/settings');
  data.commandAssume = commandLines(data.commandAssume, '/assumir');
  data.commandClose = commandLines(data.commandClose, '/encerrar');
  data.attendantSchedule = normalizeAttendantSchedule(data.attendantSchedule);
  data.attendantScheduleEnabled = !!data.attendantScheduleEnabled;
  settings.value = data;
  await loadSimulation();
}
async function saveSettings() {
  if (!settings.value) return;
  scheduleError.value = validateAttendantSchedule(settings.value.attendantSchedule);
  if (scheduleError.value) {
    showToast('error', scheduleError.value);
    return;
  }
  await act(async () => {
    await api('/settings', { method: 'PUT', body: JSON.stringify(settings.value) });
    showToast('success', 'Configurações salvas');
    await loadSettings();
  });
}
async function testOpenrouter() {
  await act(async () => {
    await api('/settings/test-openrouter', { method: 'POST' });
    showToast('success', 'Configuração OpenRouter verificada');
  });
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
  const q = new URLSearchParams();
  if (knowledgeSearch.value) q.set('search', knowledgeSearch.value);
  if (knowledgeCategory.value) q.set('category', knowledgeCategory.value);
  if (knowledgeEnabled.value) q.set('enabled', knowledgeEnabled.value);
  topics.value = await api('/knowledge' + (q.size ? '?' + q : ''));
}
async function loadCategories() {
  categoryRows.value = await api('/categories');
}
async function focusCategoryName() {
  await nextTick();
  categoryNameInput.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  categoryNameInput.value?.focus({ preventScroll: true });
}
function newCategory() {
  categoryForm.value = { name: '', enabled: true };
  void focusCategoryName();
}
function editCategory(category: Category) {
  categoryForm.value = { ...category, enabled: category.enabled !== false };
  void focusCategoryName();
}
async function saveCategory() {
  await act(async () => {
    const category = categoryForm.value!;
    const categoryId = category._id;
    const oldName = categoryId
      ? categoryRows.value.find((row) => row._id === categoryId)?.name
      : '';
    await api(categoryId ? `/categories/${categoryId}` : '/categories', {
      method: categoryId ? 'PATCH' : 'POST',
      body: JSON.stringify({ name: category.name, enabled: category.enabled }),
    });
    categoryForm.value = null;
    await loadCategories();
    const newName = categoryRows.value.find((row) => row._id === categoryId)?.name || '';
    if (oldName && knowledgeCategory.value === oldName) knowledgeCategory.value = newName;
    if (oldName && topicForm.value?.category === oldName) topicForm.value.category = newName;
    await loadTopics();
    showToast('success', 'Categoria salva.');
  });
}
async function deleteCategory(category: Category) {
  if (!confirm(`Excluir a categoria "${category.name}"?`)) return;
  await act(async () => {
    await api(`/categories/${category._id}`, { method: 'DELETE' });
    await loadCategories();
    if (knowledgeCategory.value === category.name) knowledgeCategory.value = '';
    await loadTopics();
    showToast('success', 'Categoria excluída.');
  });
}
async function focusTopicTitle() {
  await nextTick();
  topicTitleInput.value?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  topicTitleInput.value?.focus({ preventScroll: true });
}
function newTopic() {
  selectedSuggestion.value = null;
  topicForm.value = {
    title: '',
    category: '',
    alternativeQuestions: [],
    keywords: [],
    answer: '',
    enabled: true,
  };
  void focusTopicTitle();
}
function editTopic(t: any) {
  selectedSuggestion.value = null;
  topicForm.value = { ...t };
  void focusTopicTitle();
}
async function openDraftModal(clear = true) {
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
    await api(t._id ? `/knowledge/${t._id}` : '/knowledge', {
      method: t._id ? 'PATCH' : 'POST',
      body: JSON.stringify({
        title: t.title,
        category: t.category,
        alternativeQuestions: t.alternativeQuestions,
        keywords: t.keywords,
        answer: t.answer,
        enabled: t.enabled,
      }),
    });
    if (selectedSuggestion.value) {
      conversationSuggestions.value = conversationSuggestions.value.filter(
        (item) => item !== selectedSuggestion.value,
      );
      selectedSuggestion.value = null;
      conversationModalOpen.value = conversationSuggestions.value.length > 0;
    }
    topicForm.value = null;
    await loadTopics();
    showToast('success', t._id ? 'Tópico atualizado.' : 'Tópico criado.');
  });
}
async function deleteTopic(t: any) {
  if (!confirm('Excluir este tópico?')) return;
  await act(async () => {
    await api(`/knowledge/${t._id}`, { method: 'DELETE' });
    await loadTopics();
    showToast('success', 'Tópico excluído.');
  });
}
async function generateDraft() {
  await act(async () => {
    topicForm.value = await api('/knowledge/generate-draft', {
      method: 'POST',
      body: JSON.stringify({ question: draftQuestion.value, notes: draftNotes.value }),
    });
    if (!categories.value.includes(topicForm.value.category)) topicForm.value.category = '';
    topicForm.value.enabled = true;
    draftQuestion.value = '';
    draftNotes.value = '';
    draftModalOpen.value = false;
    showToast('success', 'Rascunho gerado. Revise e salve para publicar.');
    await focusTopicTitle();
  });
}
function openConversationModal() {
  conversationModalOpen.value = true;
}
function closeConversationModal() {
  if (!conversationLoading.value) conversationModalOpen.value = false;
}
async function analyzeConversations() {
  if (!validConversationCount.value) {
    conversationError.value = 'Informe uma quantidade inteira entre 1 e 100 conversas.';
    return;
  }
  const count = Number(conversationCount.value),
    controller = new AbortController();
  conversationRequest = controller;
  conversationLoading.value = true;
  conversationError.value = '';
  conversationWarning.value = '';
  conversationScanned.value = false;
  conversationScannedCount.value = null;
  conversationSuggestions.value = [];
  try {
    const data = await api('/knowledge/suggest-from-conversations', {
      method: 'POST',
      body: JSON.stringify({ count }),
      signal: controller.signal,
    });
    if (controller.signal.aborted) return;
    conversationRequestedCount.value = count;
    conversationScannedCount.value = data.scannedChats;
    conversationSuggestions.value = data.suggestions;
    conversationScanned.value = true;
    const warnings: string[] = [];
    if (data.scannedChats < count)
      warnings.push(
        `Foram encontradas apenas ${data.scannedChats} conversas privadas entre as conversas consultadas.`,
      );
    if (data.failedChats || data.failedBatches)
      warnings.push('Algumas conversas não puderam ser analisadas. Você pode tentar novamente.');
    conversationWarning.value = warnings.join(' ');
  } catch (e) {
    if (!controller.signal.aborted) conversationError.value = (e as Error).message;
  } finally {
    if (conversationRequest === controller) {
      conversationRequest = undefined;
      conversationLoading.value = false;
    }
  }
}
function reviewSuggestion(item: TopicSuggestion) {
  selectedSuggestion.value = item;
  topicForm.value = {
    title: item.title,
    category: categories.value.includes(item.category) ? item.category : '',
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
  if (selectedSuggestion.value) {
    selectedSuggestion.value = null;
    conversationModalOpen.value = true;
  }
}
function connectWs() {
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
    if (
      ['conversation.updated', 'conversation.new-message', 'handoff.requested'].includes(msg.event)
    ) {
      clearTimeout(refreshTimer);
      refreshTimer = setTimeout(() => {
        loadChats().catch(() => {});
        if (selected.value && msg.data.chatId === selected.value.chatId)
          loadMessages().catch(() => {});
      }, 350);
      if (msg.event === 'handoff.requested') {
        handoffCount.value++;
        showToast('warning', 'Uma conversa solicitou atendimento humano.');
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
});
onUnmounted(() => {
  window.visualViewport?.removeEventListener('resize', syncViewportHeight);
  window.visualViewport?.removeEventListener('scroll', syncViewportHeight);
  window.removeEventListener('resize', syncViewportHeight);
  clearToasts();
  cancelDictation();
  conversationRequest?.abort();
  ws?.close();
  clearQr();
  if (statusTimer) clearInterval(statusTimer);
  clearTimeout(searchTimer);
  clearTimeout(knowledgeTimer);
  clearTimeout(refreshTimer);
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
  ts ? new Date(ts * 1000).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' }) : '';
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
</script>
<template>
  <div v-if="!me" class="login-layout">
    <section class="login-brand">
      <div class="login-brand-inner">
        <img src="/logo-ui.png" alt="Símbolo do AtendIA" class="login-logo" />
        <div class="brand-word login-word">
          Atend
          <span>IA</span>
        </div>
        <p>Atendimento próximo, com a agilidade da inteligência artificial.</p>
      </div>
    </section>
    <section class="login-form-wrap">
      <div class="login-card panel">
        <div class="mobile-login-brand">
          <img src="/logo-ui.png" alt="" />
          <div class="brand-word">
            Atend
            <span>IA</span>
          </div>
        </div>
        <div class="login-heading">
          <h1>Bem-vindo de volta</h1>
          <p>Entre para acompanhar suas conversas.</p>
        </div>
        <form @submit.prevent="signIn" class="login-form">
          <div class="login-field">
            <label for="login">Login</label>
            <div class="login-input-wrap">
              <UserRound :size="19" aria-hidden="true" />
              <input
                id="login"
                class="field"
                v-model="login"
                autocomplete="username"
                placeholder="Seu usuário"
                required
              />
            </div>
          </div>
          <div class="login-field">
            <label for="password">Senha</label>
            <div class="login-input-wrap password-wrap">
              <LockKeyhole :size="19" aria-hidden="true" />
              <input
                id="password"
                class="field"
                v-model="password"
                :type="showPassword ? 'text' : 'password'"
                autocomplete="current-password"
                placeholder="Sua senha"
                required
              />
              <button
                type="button"
                class="password-toggle"
                :aria-label="showPassword ? 'Ocultar senha' : 'Mostrar senha'"
                :aria-pressed="showPassword"
                @click="showPassword = !showPassword"
              >
                <EyeOff v-if="showPassword" :size="19" />
                <Eye v-else :size="19" />
              </button>
            </div>
            <p class="help-text">Para novas contas, a senha precisa ter pelo menos 6 caracteres.</p>
          </div>
          <p v-if="error" class="login-error" role="alert">{{ error }}</p>
          <button class="btn login-submit" :disabled="busy">
            <LogIn :size="19" aria-hidden="true" />
            <span>{{ busy ? 'Entrando...' : 'Entrar' }}</span>
          </button>
        </form>
      </div>
    </section>
  </div>
  <div
    v-else
    class="app-shell"
    :style="
      viewportHeight
        ? {
            '--app-viewport-height': `${viewportHeight}px`,
            '--app-viewport-offset-top': `${viewportOffsetTop}px`,
          }
        : undefined
    "
  >
    <TransitionGroup name="toast" tag="div" class="toast-stack" aria-label="Notificações">
      <div
        v-for="toast in toasts"
        :key="toast.id"
        class="toast-card"
        :class="'toast-' + toast.kind"
        :role="toast.kind === 'error' || toast.kind === 'warning' ? 'alert' : 'status'"
      >
        <span class="toast-icon" aria-hidden="true">
          <CheckCircle2 v-if="toast.kind === 'success'" :size="21" />
          <TriangleAlert
            v-else-if="toast.kind === 'error' || toast.kind === 'warning'"
            :size="21"
          />
          <Info v-else :size="21" />
        </span>
        <div class="toast-copy">
          <strong>
            {{
              toast.kind === 'error'
                ? 'Erro'
                : toast.kind === 'warning'
                  ? 'Atenção'
                  : toast.kind === 'success'
                    ? 'Sucesso'
                    : 'Aviso'
            }}
          </strong>
          <p>{{ toast.message }}</p>
        </div>
        <button
          type="button"
          class="toast-close"
          :aria-label="'Fechar notificação: ' + toast.message"
          @click="dismissToast(toast.id)"
        >
          <X :size="18" />
        </button>
      </div>
    </TransitionGroup>
    <div v-if="menuOpen" class="mobile-scrim" @click="menuOpen = false"></div>
    <aside
      class="desktop-side w-60 shrink-0 p-5 flex flex-col text-white"
      :class="{ open: menuOpen }"
    >
      <div class="flex items-center gap-3 px-2 mt-2 mb-10">
        <button
          class="brand-home-link flex items-center gap-3"
          type="button"
          aria-label="Ir para Início"
          @click="setPage('home')"
        >
          <img src="/logo-ui.png" alt="" class="sidebar-logo" />
          <b class="brand-word text-xl">
            Atend
            <span>IA</span>
          </b>
        </button>
        <button class="mobile-menu-close" aria-label="Fechar menu" @click="menuOpen = false">
          <X :size="22" />
        </button>
      </div>
      <nav class="space-y-1">
        <button class="side-link" :class="{ active: page === 'home' }" @click="setPage('home')">
          <House :size="19" />
          Início
        </button>
        <button class="side-link" :class="{ active: page === 'inbox' }" @click="setPage('inbox')">
          <MessageCircle :size="19" />
          Conversas
          <span
            v-if="handoffCount"
            class="ml-auto rounded-full bg-teal-500 px-2 text-xs text-white"
          >
            {{ handoffCount }}
          </span>
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'knowledge' }"
          @click="setPage('knowledge')"
        >
          <BookOpen :size="19" />
          Conhecimento
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'categories' }"
          @click="setPage('categories')"
        >
          <Tags :size="19" />
          Categorias
        </button>
        <button
          class="side-link"
          :class="{ active: page === 'settings' }"
          @click="setPage('settings')"
        >
          <SettingsIcon :size="19" />
          Configurações
        </button>
      </nav>
      <div class="mt-auto border-t border-white/10 pt-5">
        <button
          class="sidebar-account-card"
          type="button"
          :aria-label="`Abrir configurações de ${me.name}. ${whatsappSidebarLabel}`"
          :aria-current="page === 'settings' ? 'page' : undefined"
          @click="setPage('settings')"
        >
          <span class="sidebar-account-avatar"><UserRound :size="18" /></span>
          <span class="sidebar-account-copy">
            <span class="sidebar-account-name">{{ me.name }}</span>
            <span class="sidebar-account-login">{{ me.login }}</span>
            <span
              class="sidebar-whatsapp-status"
              :class="'is-' + whatsappState"
              role="status"
              aria-live="polite"
            >
              <span class="sidebar-whatsapp-dot" aria-hidden="true"></span>
              {{ whatsappSidebarLabel }}
            </span>
          </span>
        </button>
        <button class="side-link sidebar-logout" type="button" @click="signOut">
          <LogOut :size="18" />
          <span>Sair</span>
        </button>
      </div>
    </aside>
    <main class="flex-1 min-w-0 flex flex-col">
      <header class="mobile-header">
        <button
          class="icon-button"
          aria-label="Abrir menu"
          :aria-expanded="menuOpen"
          @click="menuOpen = true"
        >
          <Menu :size="24" />
        </button>
        <button
          class="brand-home-link flex items-center gap-2"
          type="button"
          aria-label="Ir para Início"
          @click="setPage('home')"
        >
          <img src="/logo-ui.png" alt="" class="mobile-header-logo" />
          <b class="brand-word">
            Atend
            <span>IA</span>
          </b>
        </button>
        <div class="w-10"></div>
      </header>
      <div v-if="!online" class="offline-banner" role="status">
        Sem conexão. O painel precisa alcançar o servidor para atualizar as conversas.
      </div>
      <DashboardHome v-if="page === 'home'" @navigate="setPage" />
      <section
        v-else-if="page === 'inbox'"
        class="three-col grid flex-1 min-h-0"
        style="grid-template-columns: minmax(260px, 320px) minmax(360px, 1fr)"
      >
        <div
          class="chat-list bg-white border-r border-slate-200 flex flex-col min-h-0"
          :class="{ closed: !!selected }"
        >
          <div class="p-5 border-b">
            <h1 class="text-2xl font-extrabold mb-4">Conversas</h1>
            <div class="relative">
              <Search :size="17" class="absolute left-3 top-3 text-slate-400" />
              <input
                class="field with-icon"
                placeholder="Buscar nome ou número"
                v-model="search"
                @input="scheduleChatSearch"
              />
            </div>
            <div class="flex flex-wrap gap-2 mt-3">
              <button
                v-for="f in [
                  { v: '', t: 'Todas' },
                  { v: 'AI', t: 'IA' },
                  { v: 'WAITING_HUMAN', t: 'Solicitou' },
                  { v: 'HUMAN', t: 'Humano' },
                ]"
                :key="f.v"
                class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
                :class="filter === f.v ? 'bg-teal-700 text-white' : 'bg-slate-100 text-slate-500'"
                @click="
                  filter = f.v;
                  loadChats();
                "
              >
                <ListFilter v-if="!f.v" :size="14" />
                <Sparkles v-else-if="f.v === 'AI'" :size="14" />
                <BellRing v-else-if="f.v === 'WAITING_HUMAN'" :size="14" />
                <UserRound v-else :size="14" />
                {{ f.t }}
              </button>
            </div>
          </div>
          <div class="overflow-auto flex-1">
            <button
              v-for="c in visibleChats"
              :key="c.chatId"
              class="chat-row"
              :class="{ active: selected?.chatId === c.chatId }"
              @click="selectChat(c)"
            >
              <span class="chat-avatar" :class="'tone-' + avatarTone(c)">
                <img
                  v-if="avatarSrc(c)"
                  :src="avatarSrc(c)"
                  :alt="'Foto de ' + (c.name || c.pushname || c.chatId.split('@')[0])"
                  loading="lazy"
                  decoding="async"
                  referrerpolicy="no-referrer"
                  @error="markPictureFailed(c.picture!)"
                />
                <span v-else-if="avatarInitials(c)" aria-hidden="true">
                  {{ avatarInitials(c) }}
                </span>
                <UserRound v-else :size="20" aria-hidden="true" />
              </span>
              <span class="chat-row-content">
                <span class="chat-row-heading">
                  <b class="truncate">{{ c.name || c.pushname || c.chatId.split('@')[0] }}</b>
                  <span class="text-xs text-slate-400">{{ stamp(c.lastMessage?.timestamp) }}</span>
                </span>
                <span class="chat-row-preview">{{ c.lastMessage?.body || 'Abra a conversa' }}</span>
                <span class="chat-row-state">
                  {{
                    c.simulation
                      ? 'Teste local · ' + stateLabel(c.conversation.state)
                      : stateLabel(c.conversation.state)
                  }}
                </span>
              </span>
            </button>
            <p v-if="!visibleChats.length" class="p-5 text-sm text-slate-500">
              Nenhuma conversa encontrada. Conecte o WhatsApp nas configurações.
            </p>
            <button v-if="cursor !== null" class="load-more" @click="loadChats(true)">
              <ChevronDown :size="16" />
              Carregar mais
            </button>
          </div>
        </div>
        <div
          class="chat-area flex flex-col min-h-0"
          :class="{ closed: !selected }"
          style="background: #f3f7f6"
        >
          <template v-if="selected">
            <div class="conversation-header bg-white border-b px-5 py-4 flex items-center gap-3">
              <button class="mobile-back" @click="selected = null"><ArrowLeft :size="20" /></button>
              <span class="chat-avatar chat-avatar-small" :class="'tone-' + avatarTone(selected)">
                <img
                  v-if="avatarSrc(selected)"
                  :src="avatarSrc(selected)"
                  :alt="
                    'Foto de ' +
                    (selected.name || selected.pushname || selected.chatId.split('@')[0])
                  "
                  referrerpolicy="no-referrer"
                  @error="markPictureFailed(selected.picture!)"
                />
                <span v-else-if="avatarInitials(selected)" aria-hidden="true">
                  {{ avatarInitials(selected) }}
                </span>
                <UserRound v-else :size="18" aria-hidden="true" />
              </span>
              <div class="conversation-heading">
                <b class="block truncate">
                  {{ selected.name || selected.pushname || selected.chatId.split('@')[0] }}
                </b>
                <span
                  class="conversation-status"
                  :class="'state-' + selected.conversation.state.toLowerCase()"
                  :title="selected.conversation.handoffReason || undefined"
                >
                  {{
                    selected.simulation
                      ? 'Teste local · ' +
                        (simulation?.state === 'WAITING_HUMAN'
                          ? 'Aguardando atendente'
                          : simulation?.state === 'HUMAN'
                            ? 'Atendimento humano'
                            : 'IA ativa')
                      : conversationStatus(selected)
                  }}
                </span>
                <span
                  v-if="
                    selected.conversation.state === 'WAITING_HUMAN' &&
                    selected.conversation.handoffReason
                  "
                  class="conversation-reason"
                  :title="selected.conversation.handoffReason"
                >
                  {{ selected.conversation.handoffReason }}
                </span>
              </div>
              <button
                v-if="selected.simulation && simulation?.state === 'WAITING_HUMAN'"
                class="btn conversation-action"
                :disabled="busy"
                aria-label="Assumir simulação"
                title="Assumir simulação"
                @click="changeSimulationState('assume')"
              >
                <Hand :size="17" />
                <span class="action-label">Assumir</span>
              </button>
              <button
                v-if="selected.simulation && simulation?.state === 'HUMAN'"
                class="btn conversation-action"
                :disabled="busy"
                aria-label="Encerrar atendimento simulado"
                title="Encerrar atendimento simulado"
                @click="changeSimulationState('close')"
              >
                <CheckCircle2 :size="17" />
                <span class="action-label">Encerrar</span>
              </button>
              <button
                v-if="selected.simulation"
                class="btn btn-soft conversation-action"
                :disabled="busy"
                aria-label="Limpar simulação"
                title="Limpar simulação"
                @click="clearSimulation"
              >
                <Trash2 :size="17" />
                <span class="action-label">Limpar</span>
              </button>
              <button
                v-if="!selected.simulation && selected.conversation.state !== 'HUMAN'"
                class="btn conversation-action"
                :disabled="busy"
                aria-label="Assumir atendimento"
                title="Assumir atendimento"
                @click="changeState('takeover')"
              >
                <Hand :size="17" />
                <span class="action-label">Assumir</span>
                <span class="action-tooltip" aria-hidden="true">Assumir atendimento</span>
              </button>
              <button
                v-else-if="!selected.simulation"
                class="btn btn-soft conversation-action"
                :disabled="busy"
                aria-label="Encerrar atendimento"
                title="Encerrar atendimento"
                @click="changeState('close')"
              >
                <CheckCircle2 :size="17" />
                <span class="action-label">Encerrar</span>
                <span class="action-tooltip" aria-hidden="true">Encerrar atendimento</span>
              </button>
            </div>
            <div
              ref="messagesViewport"
              class="messages-viewport flex-1 overflow-auto p-5 space-y-3"
            >
              <div v-if="!selected.simulation && msgCursor !== null" class="flex justify-center">
                <button class="text-action" @click="loadMessages(true)">
                  <History :size="15" />
                  Carregar mensagens anteriores
                </button>
              </div>
              <div
                v-for="m in sortedMessages"
                :key="m.id"
                class="flex"
                :class="m.fromMe ? 'justify-end' : 'justify-start'"
              >
                <div class="message" :class="m.fromMe ? 'out' : 'in'">
                  <p class="text-sm">
                    {{ m.body || (m.hasMedia ? '[Mídia]' : '[Mensagem sem texto]') }}
                  </p>
                  <div class="message-actions flex justify-between items-center gap-4 mt-2">
                    <button
                      v-if="!selected.simulation && !m.fromMe"
                      class="text-action text-[11px]"
                      @click="suggestReply(m)"
                    >
                      <Sparkles :size="13" />
                      Sugerir resposta
                    </button>
                    <button
                      v-if="!selected.simulation && !m.fromMe"
                      class="text-action text-[11px]"
                      @click="fromMessage(m)"
                    >
                      <Plus :size="13" />
                      Criar tópico
                    </button>
                    <span v-if="selected.simulation && m.action" class="text-[10px] text-slate-400">
                      {{
                        m.action === 'customer'
                          ? 'Cliente'
                          : m.action === 'handoff'
                            ? 'Encaminhamento'
                            : m.action === 'clarify'
                              ? 'Esclarecimento'
                              : m.action === 'attendant'
                                ? 'Atendente'
                                : m.action === 'assume'
                                  ? 'Atendimento assumido'
                                  : m.action === 'close'
                                    ? 'Atendimento encerrado'
                                    : 'IA'
                      }}
                    </span>
                    <span class="text-[10px] text-slate-400">{{ stamp(m.timestamp) }}</span>
                  </div>
                  <p
                    v-if="selected.simulation && m.action === 'handoff' && m.reason"
                    class="text-[11px] text-slate-500 mt-1"
                  >
                    Motivo: {{ m.reason }}
                  </p>
                </div>
              </div>
            </div>
            <div class="bg-white border-t p-4">
              <p v-if="selected.simulation" class="help-text mb-3">
                {{
                  simulation?.state === 'WAITING_HUMAN'
                    ? 'Assuma a simulação para responder como atendente.'
                    : simulation?.state === 'HUMAN'
                      ? 'Escolha o papel antes de enviar. Nada será enviado ao WhatsApp.'
                      : 'Escreva como cliente. A resposta usa a IA e a base de conhecimento atuais; nada será enviado ao WhatsApp.'
                }}
              </p>
              <div
                v-if="selected.simulation && simulation?.state === 'HUMAN'"
                class="flex gap-2 mb-3"
                role="group"
                aria-label="Papel na simulação"
              >
                <button
                  class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
                  :class="
                    simulationRole === 'customer'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-500'
                  "
                  @click="simulationRole = 'customer'"
                >
                  Cliente
                </button>
                <button
                  class="filter-chip text-xs font-bold px-3 py-1.5 rounded-full"
                  :class="
                    simulationRole === 'attendant'
                      ? 'bg-teal-700 text-white'
                      : 'bg-slate-100 text-slate-500'
                  "
                  @click="simulationRole = 'attendant'"
                >
                  Atendente
                </button>
              </div>
              <button
                v-if="selected.simulation && simulationNeedsRetry"
                class="btn btn-soft mb-3"
                :disabled="busy"
                @click="retrySimulation"
              >
                <RefreshCw :size="16" />
                Tentar resposta novamente
              </button>
              <div v-if="!selected.simulation" class="flex gap-2 overflow-x-auto pb-3">
                <button
                  v-for="(reply, i) in quickReplies"
                  :key="i"
                  class="quick-reply shrink-0 text-xs rounded-full bg-slate-100 text-slate-600 px-3 py-2"
                  @click="editor = reply"
                >
                  <MessageSquareText :size="14" />
                  {{ reply.slice(0, 42) }}{{ reply.length > 42 ? '…' : '' }}
                </button>
              </div>
              <div
                v-if="selected.simulation && simulationImage"
                class="help-text mb-2 flex items-center gap-2"
              >
                <ImagePlus :size="16" />
                {{ simulationImage.name }}
                <button type="button" class="text-teal-700 underline" @click="clearSimulationImage">
                  Remover
                </button>
              </div>
              <div class="flex gap-3 items-end">
                <input
                  v-if="selected.simulation"
                  ref="simulationImageInput"
                  type="file"
                  accept="image/jpeg,image/png,image/webp,image/gif"
                  class="sr-only"
                  @change="chooseSimulationImage"
                />
                <button
                  v-if="selected.simulation && simulation?.state === 'AI'"
                  type="button"
                  class="btn btn-soft h-11"
                  :disabled="busy"
                  aria-label="Anexar imagem à simulação"
                  title="Anexar imagem à simulação"
                  @click="simulationImageInput?.click()"
                >
                  <ImagePlus :size="18" />
                </button>
                <textarea
                  ref="composerInput"
                  v-model="editor"
                  class="field resize-none"
                  rows="2"
                  :placeholder="
                    selected.simulation
                      ? simulationRole === 'attendant'
                        ? 'Responder como atendente'
                        : 'Digite uma mensagem como cliente'
                      : 'Escreva sua mensagem'
                  "
                  :disabled="selected.simulation && simulation?.state === 'WAITING_HUMAN'"
                  @keydown="onComposerKeydown"
                ></textarea>
                <button
                  class="btn h-11"
                  :disabled="
                    busy ||
                    (!editor.trim() && !(selected.simulation && simulationImage)) ||
                    (selected.simulation && simulation?.state === 'WAITING_HUMAN')
                  "
                  @click="send"
                >
                  <Send :size="18" />
                </button>
              </div>
            </div>
          </template>
          <div v-else class="hidden lg:flex flex-1 items-center justify-center text-center">
            <div>
              <div
                class="w-16 h-16 rounded-2xl bg-teal-100 text-teal-700 mx-auto grid place-items-center mb-5"
              >
                <MessageCircle :size="30" />
              </div>
              <h2 class="text-xl font-bold">Selecione uma conversa</h2>
              <p class="text-slate-500 mt-2">As mensagens serão consultadas no WhatsApp.</p>
            </div>
          </div>
        </div>
      </section>
      <section v-else-if="page === 'knowledge'" class="flex-1 overflow-auto p-5 lg:p-8">
        <div class="max-w-6xl mx-auto">
          <div class="knowledge-heading mb-7">
            <div>
              <h1 class="text-3xl font-extrabold">Conhecimento</h1>
              <p class="text-slate-500 mt-1">Informações verificadas usadas nas respostas da IA.</p>
            </div>
            <div class="knowledge-heading-actions">
              <button class="btn btn-soft" type="button" @click="openDraftModal()">
                <Sparkles :size="18" />
                Criar rascunho com IA
              </button>
              <button
                class="btn btn-soft"
                type="button"
                :disabled="!!topicForm"
                @click="openConversationModal"
              >
                <MessageCircle :size="18" />
                Sugerir pelas conversas
              </button>
              <button class="btn" type="button" @click="newTopic">
                <Plus :size="18" />
                Novo tópico
              </button>
            </div>
          </div>
          <div v-if="!topicForm">
            <div class="relative mb-4">
              <Search :size="18" class="absolute top-3 left-3 text-slate-400" />
              <input
                class="field with-icon"
                placeholder="Buscar tópicos"
                v-model="knowledgeSearch"
                @input="scheduleKnowledgeSearch"
              />
            </div>
            <div class="knowledge-filters mb-4">
              <select
                class="field"
                v-model="knowledgeCategory"
                aria-label="Filtrar categoria"
                @change="loadTopics"
              >
                <option value="">Todas as categorias</option>
                <option v-for="category in categories" :key="category" :value="category">
                  {{ category }}
                </option>
              </select>
              <select
                class="field"
                v-model="knowledgeEnabled"
                aria-label="Filtrar estado"
                @change="loadTopics"
              >
                <option value="">Todos</option>
                <option value="true">Ativos</option>
                <option value="false">Pausados</option>
              </select>
            </div>
            <div v-for="t in topics" :key="t._id" class="panel p-5 mb-3">
              <div class="flex justify-between gap-3">
                <div>
                  <span class="text-xs text-teal-700 font-bold">
                    {{
                      t.source === 'additional_instructions'
                        ? 'Automático · Instruções adicionais'
                        : t.category || 'Sem categoria'
                    }}
                  </span>
                  <h3 class="font-bold text-lg mt-1">{{ t.title }}</h3>
                </div>
                <span class="text-xs" :class="t.enabled ? 'text-teal-700' : 'text-slate-400'">
                  {{ t.enabled ? 'Ativo' : 'Pausado' }}
                </span>
              </div>
              <p class="text-sm text-slate-600 mt-2 line-clamp-2">{{ t.answer }}</p>
              <p v-if="t.source === 'additional_instructions'" class="help-text mt-3">
                Este tópico acompanha as Instruções adicionais nas Configurações.
              </p>
              <div v-else class="knowledge-item-actions">
                <button class="text-action text-sm" type="button" @click="editTopic(t)">
                  <Pencil :size="15" />
                  Editar
                </button>
                <button class="text-action text-sm danger-link" @click="deleteTopic(t)">
                  <Trash2 :size="15" />
                  Excluir
                </button>
              </div>
            </div>
            <p v-if="!topics.length" class="panel p-8 text-slate-500">
              Ainda não há tópicos. Crie o primeiro com uma resposta confirmada.
            </p>
          </div>
          <form
            v-else
            class="panel knowledge-form p-5 lg:p-7 space-y-4"
            @submit.prevent="saveTopic"
          >
            <div>
              <h2 class="font-extrabold text-xl">
                {{ topicForm._id ? 'Editar tópico' : 'Novo tópico' }}
              </h2>
              <p class="help-text">
                Revise as informações antes de salvar. A IA usa apenas tópicos ativos nas respostas.
              </p>
            </div>
            <div v-if="selectedSuggestion" class="suggestion-source">
              <b>Trechos da conversa: {{ selectedSuggestion.source.name }}</b>
              <p>
                <strong>Cliente:</strong>
                {{ selectedSuggestion.source.question }}
              </p>
              <p>
                <strong>Conta:</strong>
                {{ selectedSuggestion.source.answer }}
              </p>
              <small>
                Confirme os fatos antes de ativar este tópico. A resposta da conta pode ter sido
                enviada pela automação.
              </small>
            </div>
            <div>
              <label for="topic-title" class="label">Título</label>
              <input
                id="topic-title"
                ref="topicTitleInput"
                class="field"
                v-model="topicForm.title"
                required
                maxlength="120"
              />
            </div>
            <div>
              <label for="topic-category" class="label">Categoria</label>
              <select id="topic-category" class="field" v-model="topicForm.category" required>
                <option value="" disabled>Selecione uma categoria</option>
                <option v-for="category in categories" :key="category" :value="category">
                  {{ category }}
                </option>
              </select>
              <p class="help-text">Organiza o assunto e facilita a busca e os filtros.</p>
            </div>
            <div>
              <label for="topic-questions" class="label">
                Perguntas alternativas (uma por linha)
              </label>
              <textarea
                id="topic-questions"
                class="field"
                rows="3"
                :value="topicForm.alternativeQuestions.join('\n')"
                @input="
                  topicForm.alternativeQuestions = ($event.target as HTMLTextAreaElement).value
                    .split('\n')
                    .map((x) => x.trim())
                    .filter(Boolean)
                "
              ></textarea>
            </div>
            <div>
              <label for="topic-keywords" class="label">
                Palavras-chave (separadas por vírgula)
              </label>
              <input
                id="topic-keywords"
                class="field"
                :value="topicForm.keywords.join(', ')"
                @input="
                  topicForm.keywords = ($event.target as HTMLInputElement).value
                    .split(',')
                    .map((x) => x.trim())
                    .filter(Boolean)
                "
              />
            </div>
            <div>
              <label for="topic-answer" class="label">Resposta</label>
              <textarea
                id="topic-answer"
                class="field"
                rows="7"
                v-model="topicForm.answer"
                required
              ></textarea>
              <p class="help-text">
                Escreva somente informações confirmadas para evitar respostas incorretas.
              </p>
            </div>
            <label class="flex items-center gap-2 text-sm">
              <input type="checkbox" v-model="topicForm.enabled" />
              Ativo
            </label>
            <div class="knowledge-form-actions">
              <button class="btn btn-light" type="button" @click="cancelTopic">
                <X :size="17" />
                Cancelar
              </button>
              <button class="btn" type="submit" :disabled="busy">
                <Check :size="17" />
                Salvar tópico
              </button>
            </div>
          </form>
        </div>
        <div
          v-if="draftModalOpen"
          class="draft-modal-backdrop"
          @click.self="closeDraftModal"
          @keydown.esc.stop="closeDraftModal"
        >
          <div
            class="panel draft-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="draft-modal-title"
          >
            <div class="flex justify-between items-start gap-3">
              <div>
                <h2 id="draft-modal-title" class="font-extrabold text-xl flex items-center gap-2">
                  <Sparkles :size="20" />
                  Criar rascunho com IA
                </h2>
                <p class="text-sm text-slate-500 mt-2">
                  Informe a pergunta e os fatos confirmados. O rascunho será aberto para revisão
                  antes de salvar.
                </p>
              </div>
              <button
                class="icon-button"
                type="button"
                aria-label="Fechar"
                :disabled="busy"
                @click="closeDraftModal"
              >
                <X :size="20" />
              </button>
            </div>
            <form class="space-y-4 mt-5" @submit.prevent="generateDraft">
              <div>
                <label for="draft-question" class="label">Pergunta do cliente</label>
                <div class="dictation-field">
                  <textarea
                    id="draft-question"
                    ref="draftQuestionInput"
                    class="field"
                    rows="3"
                    v-model="draftQuestion"
                    maxlength="500"
                    required
                  ></textarea>
                  <button
                    class="dictation-button"
                    :class="{ recording: dictationField === 'question' }"
                    type="button"
                    :disabled="
                      busy ||
                      !SpeechRecognitionClass ||
                      (!!dictationField && dictationField !== 'question') ||
                      dictationStopping
                    "
                    :aria-label="
                      dictationField === 'question'
                        ? 'Parar ditado da pergunta'
                        : 'Ditar pergunta do cliente'
                    "
                    :aria-pressed="dictationField === 'question'"
                    :title="dictationField === 'question' ? 'Parar ditado' : 'Ditar pergunta'"
                    @click="toggleDictation('question')"
                  >
                    <Square v-if="dictationField === 'question'" :size="17" />
                    <Mic v-else :size="19" />
                  </button>
                </div>
              </div>
              <div>
                <label for="draft-notes" class="label">Resposta ou notas verificadas</label>
                <div class="dictation-field">
                  <textarea
                    id="draft-notes"
                    class="field"
                    rows="5"
                    v-model="draftNotes"
                    maxlength="3000"
                    required
                  ></textarea>
                  <button
                    class="dictation-button"
                    :class="{ recording: dictationField === 'notes' }"
                    type="button"
                    :disabled="
                      busy ||
                      !SpeechRecognitionClass ||
                      (!!dictationField && dictationField !== 'notes') ||
                      dictationStopping
                    "
                    :aria-label="
                      dictationField === 'notes'
                        ? 'Parar ditado das notas'
                        : 'Ditar resposta ou notas verificadas'
                    "
                    :aria-pressed="dictationField === 'notes'"
                    :title="dictationField === 'notes' ? 'Parar ditado' : 'Ditar notas'"
                    @click="toggleDictation('notes')"
                  >
                    <Square v-if="dictationField === 'notes'" :size="17" />
                    <Mic v-else :size="19" />
                  </button>
                </div>
                <p class="help-text">
                  A IA organiza seu texto; não inclua informações sem confirmação.
                </p>
              </div>
              <p v-if="dictationField" class="help-text dictation-status" role="status">
                {{
                  dictationStopping
                    ? 'Finalizando ditado…'
                    : 'Ouvindo… Toque no quadrado para parar.'
                }}
              </p>
              <p v-else-if="!SpeechRecognitionClass" class="help-text">
                Ditado indisponível neste navegador. Você ainda pode digitar normalmente.
              </p>
              <p v-if="dictationError" class="message-generation-error" role="alert">
                {{ dictationError }}
              </p>
              <div class="knowledge-form-actions">
                <button
                  class="btn btn-light"
                  type="button"
                  :disabled="busy"
                  @click="closeDraftModal"
                >
                  <X :size="17" />
                  Cancelar
                </button>
                <button
                  class="btn"
                  type="submit"
                  :disabled="
                    busy || !!dictationField || !draftQuestion.trim() || !draftNotes.trim()
                  "
                >
                  <Sparkles :size="17" />
                  Gerar rascunho
                </button>
              </div>
            </form>
          </div>
        </div>
        <div
          v-if="conversationModalOpen"
          class="draft-modal-backdrop"
          @click.self="closeConversationModal"
          @keydown.esc.stop="closeConversationModal"
        >
          <div
            class="panel draft-modal conversation-suggestions-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="conversation-modal-title"
          >
            <div class="flex justify-between items-start gap-3">
              <div>
                <h2
                  id="conversation-modal-title"
                  class="font-extrabold text-xl flex items-center gap-2"
                >
                  <MessageCircle :size="20" />
                  Tópicos das conversas
                </h2>
                <p class="text-sm text-slate-500 mt-2">
                  Escolha quantas conversas privadas recentes deseja analisar. Trechos de texto
                  serão enviados à IA para encontrar perguntas com respostas. Revise cada sugestão
                  antes de salvar.
                </p>
              </div>
              <button
                class="icon-button"
                type="button"
                aria-label="Fechar"
                :disabled="conversationLoading"
                @click="closeConversationModal"
              >
                <X :size="20" />
              </button>
            </div>
            <div class="mt-5">
              <label for="conversation-count" class="label">Quantidade de conversas</label>
              <input
                id="conversation-count"
                v-model.number="conversationCount"
                class="field"
                type="number"
                min="1"
                max="100"
                step="1"
                inputmode="numeric"
                :disabled="conversationLoading"
              />
              <div
                class="conversation-count-options"
                role="group"
                aria-label="Quantidades sugeridas"
              >
                <button
                  v-for="count in [20, 40, 60, 80, 100]"
                  :key="count"
                  type="button"
                  class="conversation-count-option"
                  :class="{ selected: Number(conversationCount) === count }"
                  :aria-pressed="Number(conversationCount) === count"
                  :disabled="conversationLoading"
                  @click="conversationCount = count"
                >
                  {{ count }}
                </button>
              </div>
              <p class="help-text">
                De 1 a 100 conversas. Quantidades maiores podem demorar mais e usar mais chamadas da
                IA.
              </p>
              <p v-if="!validConversationCount" class="message-generation-error" role="alert">
                Informe um número inteiro de 1 a 100.
              </p>
              <div class="flex justify-end mt-4">
                <button
                  class="btn"
                  type="button"
                  :disabled="
                    conversationLoading ||
                    !validConversationCount ||
                    session?.status !== 'WORKING' ||
                    !settings?.aiConfigured
                  "
                  @click="analyzeConversations"
                >
                  <Sparkles :size="17" />
                  {{
                    conversationLoading
                      ? 'Analisando conversas…'
                      : conversationScanned
                        ? 'Analisar novamente'
                        : `Analisar ${conversationCount} ${Number(conversationCount) === 1 ? 'conversa' : 'conversas'}`
                  }}
                </button>
              </div>
              <p v-if="session?.status !== 'WORKING'" class="help-text mt-2">
                Conecte o WhatsApp para analisar as conversas.
              </p>
              <p v-else-if="!settings?.aiConfigured" class="help-text mt-2">
                Configure a IA no servidor para analisar as conversas.
              </p>
            </div>
            <p v-if="conversationScanned" class="help-text mt-4" role="status">
              Conversas consultadas: {{ conversationScannedCount }} de
              {{ conversationRequestedCount }} solicitadas.
            </p>
            <p v-if="conversationError" class="login-error mt-4" role="alert">
              {{ conversationError }}
            </p>
            <p v-if="conversationWarning" class="help-text mt-4" role="status">
              {{ conversationWarning }}
            </p>
            <p v-if="conversationScanned && !conversationSuggestions.length" class="help-text mt-5">
              Nenhum tópico com resposta clara foi encontrado nas conversas analisadas.
            </p>
            <div v-if="conversationSuggestions.length" class="suggestion-list mt-5">
              <div
                v-for="(item, index) in conversationSuggestions"
                :key="item.source.chatId + '-' + item.title"
                class="suggestion-card"
              >
                <span class="text-xs text-teal-700 font-bold">
                  {{ item.category || 'Outros' }} · {{ item.source.name }}
                </span>
                <h3 class="font-bold mt-1">{{ item.title }}</h3>
                <p class="text-sm text-slate-600 mt-2">{{ item.answer }}</p>
                <details class="mt-3">
                  <summary class="text-action text-sm">Ver trechos da conversa</summary>
                  <p class="text-sm mt-2">
                    <strong>Cliente:</strong>
                    {{ item.source.question }}
                  </p>
                  <p class="text-sm mt-1">
                    <strong>Conta:</strong>
                    {{ item.source.answer }}
                  </p>
                </details>
                <button class="btn btn-soft mt-4" type="button" @click="reviewSuggestion(item)">
                  <Pencil :size="16" />
                  Revisar tópico {{ index + 1 }}
                </button>
              </div>
            </div>
          </div>
        </div>
      </section>
      <section v-else-if="page === 'categories'" class="flex-1 overflow-auto p-5 lg:p-8">
        <div class="max-w-6xl mx-auto">
          <div class="knowledge-heading mb-7">
            <div>
              <h1 class="text-3xl font-extrabold">Categorias</h1>
              <p class="text-slate-500 mt-1">Organize os assuntos da base de conhecimento.</p>
            </div>
            <div class="knowledge-heading-actions">
              <button class="btn" type="button" @click="newCategory">
                <Plus :size="18" />
                Nova categoria
              </button>
            </div>
          </div>
          <div v-if="!categoryForm" class="category-section">
            <div class="category-toolbar">
              <div class="category-search">
                <Search :size="18" aria-hidden="true" />
                <input
                  v-model="categorySearch"
                  type="search"
                  aria-label="Buscar categorias"
                  placeholder="Buscar categorias"
                />
              </div>
              <span class="category-count">
                {{ visibleCategories.length }}
                {{ visibleCategories.length === 1 ? 'categoria' : 'categorias' }}
              </span>
            </div>
            <div v-if="visibleCategories.length" class="category-grid">
              <article
                v-for="category in visibleCategories"
                :key="category._id"
                class="panel category-card"
                :class="{ 'category-card--inactive': category.enabled === false }"
              >
                <div class="category-card-main">
                  <span class="category-card-icon"><Tags :size="20" aria-hidden="true" /></span>
                  <div class="category-card-copy">
                    <h2>{{ category.name }}</h2>
                    <span
                      class="category-state"
                      :class="
                        category.enabled === false
                          ? 'category-state--inactive'
                          : 'category-state--active'
                      "
                    >
                      {{ category.enabled === false ? 'Inativa' : 'Ativa' }}
                    </span>
                  </div>
                </div>
                <p class="category-card-description">
                  {{
                    category.enabled === false
                      ? 'Os tópicos desta categoria estão pausados nas respostas da IA.'
                      : 'Os tópicos desta categoria podem ser usados nas respostas da IA.'
                  }}
                </p>
                <div class="knowledge-item-actions">
                  <button class="text-action text-sm" type="button" @click="editCategory(category)">
                    <Pencil :size="15" />
                    Editar
                  </button>
                  <button
                    class="text-action text-sm danger-link"
                    type="button"
                    @click="deleteCategory(category)"
                  >
                    <Trash2 :size="15" />
                    Excluir
                  </button>
                </div>
              </article>
            </div>
            <p v-else class="panel category-empty">
              {{
                categoryRows.length
                  ? 'Nenhuma categoria corresponde à busca.'
                  : 'Ainda não há categorias. Crie a primeira para organizar seus tópicos.'
              }}
            </p>
          </div>
          <form
            v-else
            class="panel knowledge-form category-form p-5 lg:p-7 space-y-4"
            @submit.prevent="saveCategory"
          >
            <h2 class="font-extrabold text-xl">
              {{ categoryForm._id ? 'Editar categoria' : 'Nova categoria' }}
            </h2>
            <div>
              <label for="category-name" class="label">Nome</label>
              <input
                id="category-name"
                ref="categoryNameInput"
                class="field"
                v-model="categoryForm.name"
                required
                maxlength="80"
              />
            </div>
            <label class="category-enabled-control">
              <input v-model="categoryForm.enabled" type="checkbox" />
              <span>
                <strong>Categoria ativa</strong>
                <small>
                  Ao desativar, os tópicos ficam salvos, mas a IA não os usa nas respostas.
                </small>
              </span>
            </label>
            <div class="knowledge-form-actions">
              <button class="btn btn-light" type="button" @click="categoryForm = null">
                <X :size="17" />
                Cancelar
              </button>
              <button class="btn" type="submit" :disabled="busy">
                <Check :size="17" />
                Salvar categoria
              </button>
            </div>
          </form>
        </div>
      </section>
      <section v-else class="flex-1 overflow-auto p-5 lg:p-8">
        <div class="max-w-6xl mx-auto">
          <h1 class="text-3xl font-extrabold">Configurações</h1>
          <p class="text-slate-500 mt-1 mb-7">Controle a conexão e as regras da automação.</p>
          <div class="settings-layout">
            <div class="panel whatsapp-panel">
              <div class="whatsapp-layout">
                <div class="whatsapp-identity" :class="'whatsapp-identity--' + whatsappState">
                  <div class="whatsapp-identity-top">
                    <span class="whatsapp-brand-icon"><MessageCircle :size="25" /></span>
                    <span class="whatsapp-live-badge">
                      <span class="status-dot" :class="whatsappState"></span>
                      {{ whatsappSidebarLabel }}
                    </span>
                  </div>
                  <div>
                    <p class="whatsapp-kicker">WhatsApp da loja</p>
                    <h2>{{ online ? sessionLabel(session?.status) : 'Status indisponível' }}</h2>
                    <p
                      v-if="whatsappState === 'connected' && connectedPhone"
                      class="whatsapp-number"
                    >
                      {{ connectedPhone }}
                    </p>
                    <p v-else class="whatsapp-identity-description">
                      {{
                        whatsappState === 'pending'
                          ? 'Conclua a conexão no celular para começar a atender.'
                          : whatsappState === 'connected'
                            ? 'Pronto para receber e responder às conversas.'
                            : whatsappState === 'failed'
                              ? 'Verifique a conexão e tente novamente.'
                              : whatsappState === 'unknown'
                                ? 'Aguardando a verificação da conexão.'
                                : 'Conecte seu número para acompanhar as conversas.'
                      }}
                    </p>
                  </div>
                </div>
                <div class="whatsapp-controls">
                  <div class="whatsapp-controls-header">
                    <div>
                      <h3>Conexão do WhatsApp</h3>
                      <p>Gerencie o número usado no atendimento.</p>
                    </div>
                    <button
                      class="whatsapp-refresh"
                      type="button"
                      :disabled="busy"
                      aria-label="Verificar conexão do WhatsApp"
                      title="Verificar conexão"
                      @click="refreshWhatsappStatus"
                    >
                      <RefreshCw :size="18" />
                    </button>
                  </div>
                  <div v-if="session?.status === 'SCAN_QR_CODE'" class="qr-area">
                    <div class="pairing-tabs" role="group" aria-label="Forma de conexão">
                      <button
                        type="button"
                        class="btn"
                        :class="pairingMode === 'qr' ? '' : 'btn-light'"
                        @click="choosePairingMode('qr')"
                      >
                        QR Code
                      </button>
                      <button
                        type="button"
                        class="btn"
                        :class="pairingMode === 'code' ? '' : 'btn-light'"
                        @click="choosePairingMode('code')"
                      >
                        Código no celular
                      </button>
                    </div>
                    <div v-if="pairingMode === 'qr'" class="qr-content">
                      <div class="qr-visual">
                        <img
                          v-if="qr"
                          :src="qr"
                          alt="QR Code para conectar o WhatsApp"
                          class="qr-image"
                        />
                        <div v-else class="qr-placeholder">
                          {{ qrLoading ? 'Carregando QR Code…' : 'Aguardando QR Code…' }}
                        </div>
                      </div>
                      <div class="qr-instructions">
                        <b>Leia o código com o celular</b>
                        <p>
                          No WhatsApp, abra Aparelhos conectados → Conectar um aparelho e aponte a
                          câmera para o código.
                        </p>
                        <p>Se este painel estiver no mesmo celular, use “Código no celular”.</p>
                        <button
                          class="btn btn-soft"
                          type="button"
                          :disabled="qrLoading"
                          @click="loadQr"
                        >
                          <RefreshCw :size="16" />
                          Atualizar QR Code
                        </button>
                      </div>
                    </div>
                    <div v-else class="pairing-code-form">
                      <label class="label" for="pairingPhone">Número com DDI e DDD</label>
                      <input
                        id="pairingPhone"
                        :value="pairingPhone"
                        @input="onPairingPhoneInput"
                        class="field"
                        type="tel"
                        inputmode="tel"
                        autocomplete="tel"
                        maxlength="22"
                        placeholder="+55 (67) 99999-9999"
                        :disabled="busy"
                      />
                      <p class="help-text">
                        No WhatsApp, abra Aparelhos conectados → Conectar um aparelho → Conectar com
                        número de telefone. Digite o código exibido aqui.
                      </p>
                      <button
                        class="btn btn-soft mt-3"
                        type="button"
                        :disabled="busy"
                        @click="requestPairingCode"
                      >
                        {{ pairingCode ? 'Gerar novo código' : 'Gerar código' }}
                      </button>
                      <p v-if="pairingCode" class="pairing-code" role="status">{{ pairingCode }}</p>
                      <p v-if="pairingError" class="help-text pairing-error" role="alert">
                        {{ pairingError }} Se não funcionar, tente o QR Code.
                      </p>
                    </div>
                  </div>
                  <div
                    v-else-if="session?.status === 'WORKING'"
                    class="whatsapp-guidance whatsapp-guidance--connected"
                  >
                    <CheckCircle2 :size="22" />
                    <div>
                      <b>Tudo pronto para atender</b>
                      <p>
                        O número está conectado. Você pode continuar usando o WhatsApp no celular.
                      </p>
                    </div>
                  </div>
                  <div v-else-if="whatsappState === 'pending'" class="whatsapp-guidance">
                    <RefreshCw :size="22" class="spin" />
                    <div>
                      <b>Preparando a conexão</b>
                      <p>
                        Conclua a confirmação no celular. O QR Code ou o código de pareamento
                        aparecerá quando estiver disponível.
                      </p>
                    </div>
                  </div>
                  <div
                    v-else-if="session?.status === 'FAILED'"
                    class="whatsapp-guidance whatsapp-guidance--failed"
                  >
                    <TriangleAlert :size="22" />
                    <div>
                      <b>A conexão falhou</b>
                      <p>{{ session?.reason || 'Tente conectar novamente.' }}</p>
                    </div>
                  </div>
                  <div v-else-if="whatsappState === 'unknown'" class="whatsapp-guidance">
                    <RefreshCw :size="22" />
                    <div>
                      <b>Verificando a conexão</b>
                      <p>
                        Não foi possível confirmar o estado do WhatsApp. Use o botão acima para
                        consultar novamente.
                      </p>
                    </div>
                  </div>
                  <div v-else class="whatsapp-guidance">
                    <Link2 :size="22" />
                    <div>
                      <b>Conecte seu WhatsApp</b>
                      <p>Após conectar, as conversas aparecerão no painel.</p>
                    </div>
                  </div>
                  <p
                    v-if="qrMessage && session?.status !== 'WORKING'"
                    class="whatsapp-feedback"
                    role="status"
                  >
                    {{ qrMessage }}
                  </p>
                  <div class="whatsapp-actions">
                    <button
                      v-if="whatsappState === 'disconnected' || whatsappState === 'failed'"
                      class="btn"
                      type="button"
                      :disabled="busy"
                      @click="connectWhatsapp"
                    >
                      <Link2 :size="17" />
                      {{ whatsappState === 'failed' ? 'Tentar novamente' : 'Conectar WhatsApp' }}
                    </button>
                    <button
                      v-if="whatsappState === 'connected' || whatsappState === 'pending'"
                      class="btn btn-danger"
                      type="button"
                      :disabled="busy"
                      @click="disconnectWhatsapp"
                    >
                      <Unplug :size="17" />
                      Desconectar
                    </button>
                  </div>
                </div>
              </div>
            </div>
            <div v-if="settings" class="panel settings-card settings-automation">
              <h2 class="font-extrabold text-lg flex gap-2 items-center">
                <Bot :size="20" />
                Automação
              </h2>
              <div>
                <label class="flex gap-2">
                  <input type="checkbox" v-model="settings.simulationEnabled" />
                  Mostrar conversa de simulação
                </label>
                <p class="help-text">
                  Exibe uma conversa de teste na lista, mesmo sem WhatsApp conectado. Envie
                  mensagens como cliente para verificar as respostas da IA, sem envio real.
                </p>
              </div>
              <div>
                <label class="flex gap-2">
                  <input type="checkbox" v-model="settings.automationEnabled" />
                  Respostas automáticas ativas
                </label>
                <p class="help-text">
                  Quando desligada, a IA não envia respostas. O painel continua disponível para
                  atendimento humano.
                </p>
              </div>
              <div>
                <label class="flex gap-2">
                  <input type="checkbox" v-model="settings.attendantAvailable" />
                  Atendente disponível
                </label>
                <p class="help-text">
                  Se estiver desligado, clientes encaminhados recebem a mensagem de
                  indisponibilidade.
                </p>
              </div>
              <div class="attendant-schedule-editor">
                <div class="attendant-schedule-heading">
                  <div>
                    <h3>Horários do atendente</h3>
                    <p>
                      Defina quando a equipe pode receber novos atendimentos. Fora desses horários,
                      a automação encaminha a conversa e envia a mensagem de indisponibilidade.
                    </p>
                  </div>
                  <button
                    class="btn btn-soft"
                    type="button"
                    :aria-expanded="scheduleComposerOpen"
                    @click="scheduleComposerOpen = !scheduleComposerOpen"
                  >
                    <Sparkles :size="16" />
                    Gerar agenda com IA
                  </button>
                </div>
                <label class="attendant-schedule-switch">
                  <input type="checkbox" v-model="settings.attendantScheduleEnabled" />
                  <span>Usar horários de atendimento</span>
                </label>
                <p class="help-text">
                  {{
                    settings.attendantScheduleEnabled
                      ? 'O começo de cada intervalo conta como disponível; o fim, como indisponível. Um horário que termina antes de começar continua no dia seguinte.'
                      : 'A agenda está desligada; vale apenas a chave “Atendente disponível”.'
                  }}
                  Fuso: {{ settings.attendantTimeZone || 'America/Campo_Grande' }}.
                </p>
                <div v-if="scheduleComposerOpen" class="attendant-schedule-composer">
                  <label class="label" for="attendantSchedulePrompt">
                    Descreva os horários para a IA
                  </label>
                  <textarea
                    id="attendantSchedulePrompt"
                    v-model="schedulePrompt"
                    class="field"
                    rows="3"
                    maxlength="1200"
                    placeholder="Ex.: segunda das 07:00 às 12:00 e das 15:00 às 20:00; terça das 08:00 às 20:00. Demais dias fechados."
                  ></textarea>
                  <div class="attendant-schedule-composer-actions">
                    <p class="help-text">A IA preenche a agenda abaixo. Revise antes de salvar.</p>
                    <button
                      class="btn"
                      type="button"
                      :disabled="generatingSchedule || busy"
                      @click="generateAttendantSchedule"
                    >
                      <RefreshCw v-if="generatingSchedule" :size="16" class="spin" />
                      <Sparkles v-else :size="16" />
                      {{ generatingSchedule ? 'Gerando…' : 'Gerar horários' }}
                    </button>
                  </div>
                </div>
                <div v-if="settings.attendantScheduleEnabled" class="attendant-week">
                  <div
                    v-for="day in settings.attendantSchedule"
                    :key="day.day"
                    class="attendant-day"
                  >
                    <div class="attendant-day-name">
                      <strong>{{ attendantDayNames[day.day] }}</strong>
                      <span v-if="!day.intervals.length">Sem atendimento</span>
                    </div>
                    <div class="attendant-day-slots">
                      <div
                        v-for="(slot, index) in day.intervals"
                        :key="index"
                        class="attendant-time-slot"
                      >
                        <label :for="`attendant-start-${day.day}-${index}`">Das</label>
                        <input
                          :id="`attendant-start-${day.day}-${index}`"
                          v-model="slot.start"
                          type="time"
                          class="field"
                          required
                        />
                        <label :for="`attendant-end-${day.day}-${index}`">às</label>
                        <input
                          :id="`attendant-end-${day.day}-${index}`"
                          v-model="slot.end"
                          type="time"
                          class="field"
                          required
                        />
                        <button
                          class="attendant-remove-slot"
                          type="button"
                          :aria-label="`Remover intervalo ${index + 1} de ${attendantDayNames[day.day]}`"
                          @click="
                            day.intervals.splice(index, 1);
                            scheduleError = '';
                          "
                          title="Remover intervalo"
                        >
                          <Trash2 :size="16" />
                        </button>
                      </div>
                    </div>
                    <button
                      class="attendant-add-slot"
                      type="button"
                      :disabled="day.intervals.length >= 4"
                      :aria-label="`Adicionar intervalo em ${attendantDayNames[day.day]}`"
                      @click="addAttendantInterval(day)"
                    >
                      <Plus :size="15" />
                      Intervalo
                    </button>
                  </div>
                </div>
                <p v-if="scheduleError" class="message-generation-error" role="alert">
                  {{ scheduleError }}
                </p>
              </div>
              <div>
                <div class="message-label-row">
                  <label class="label" for="unavailableMessage">
                    Mensagem de indisponibilidade
                  </label>
                  <button
                    class="generate-message-button"
                    type="button"
                    aria-label="Gerar Mensagem de indisponibilidade com IA"
                    title="Gerar com IA"
                    :disabled="!!generatingMessage"
                    @click="generateMessage('unavailableMessage')"
                  >
                    <RefreshCw
                      v-if="generatingMessage === 'unavailableMessage'"
                      :size="16"
                      class="spin"
                    />
                    <Sparkles v-else :size="16" />
                  </button>
                </div>
                <textarea
                  id="unavailableMessage"
                  class="field"
                  v-model="settings.unavailableMessage"
                  maxlength="1000"
                ></textarea>
                <p class="help-text">
                  Enviada quando alguém pede atendimento e não há atendente disponível.
                </p>
                <p
                  v-if="messageGenerationErrors.unavailableMessage"
                  class="message-generation-error"
                  role="alert"
                >
                  {{ messageGenerationErrors.unavailableMessage }}
                </p>
              </div>
              <div>
                <label class="label">Resposta manual pelo celular</label>
                <select class="field" v-model="settings.manualPhoneBehavior">
                  <option value="AUTO_TAKEOVER">Assumir automaticamente</option>
                  <option value="KEEP_AI">Continuar com IA</option>
                  <option value="TEMP_PAUSE">Pausar temporariamente</option>
                </select>
                <p class="help-text">
                  Define o que acontece quando você responde diretamente pelo celular ou WhatsApp
                  Web.
                </p>
              </div>
              <div v-if="settings.manualPhoneBehavior === 'TEMP_PAUSE'">
                <label class="label">Pausa (minutos)</label>
                <input
                  class="field"
                  type="number"
                  min="1"
                  max="1440"
                  v-model.number="settings.temporaryPauseMinutes"
                />
                <p class="help-text">
                  Durante a pausa, a IA não responde; a próxima mensagem após o prazo pode
                  reativá-la.
                </p>
              </div>
            </div>
            <div v-if="settings" class="panel settings-card settings-ai">
              <h2 class="font-extrabold text-lg flex gap-2 items-center">
                <Sparkles :size="20" />
                Inteligência artificial
              </h2>
              <div class="server-config" :class="settings.aiConfigured ? 'ready' : 'missing'">
                <b>
                  {{
                    settings.aiConfigured
                      ? 'OpenRouter configurado no servidor'
                      : 'OpenRouter ainda não configurado'
                  }}
                </b>
                <p class="help-text">
                  A chave e os modelos de texto, imagem e transcrição ficam no arquivo .env do
                  servidor. Eles não são exibidos nem alterados no painel.
                </p>
                <p v-if="!settings.audioConfigured" class="help-text">
                  Transcrição de áudio indisponível até definir o modelo no servidor.
                </p>
                <p v-if="!settings.imageConfigured" class="help-text">
                  Leitura de imagens indisponível até definir OPENROUTER_IMAGE_MODEL no servidor.
                </p>
                <button
                  v-if="settings.aiConfigured"
                  class="btn btn-soft mt-3"
                  :disabled="busy"
                  @click="testOpenrouter"
                >
                  <FlaskConical :size="17" />
                  Testar configuração
                </button>
              </div>
              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="label">Mensagens anteriores (1–30)</label>
                  <input
                    class="field"
                    type="number"
                    min="1"
                    max="30"
                    v-model.number="settings.historyLimit"
                  />
                  <p class="help-text">Contexto recente enviado à IA, além das mensagens novas.</p>
                </div>
                <div>
                  <label class="label">Espera (0–30 s)</label>
                  <input
                    class="field"
                    type="number"
                    min="0"
                    max="30"
                    v-model.number="settings.responseDelaySeconds"
                  />
                  <p class="help-text">
                    A cada nova mensagem, a contagem recomeça para juntar o lote.
                  </p>
                </div>
                <div>
                  <label class="label">Temperatura (0–1)</label>
                  <input
                    class="field"
                    type="number"
                    min="0"
                    max="1"
                    step="0.1"
                    v-model.number="settings.temperature"
                  />
                  <p class="help-text">Valores menores deixam as respostas mais consistentes.</p>
                </div>
                <div>
                  <label class="label">Esforço de raciocínio</label>
                  <select class="field" v-model="settings.reasoningEffort">
                    <option value="">Padrão do modelo</option>
                    <option value="low">Baixo</option>
                    <option value="medium">Médio</option>
                    <option value="high">Alto</option>
                  </select>
                  <p class="help-text">Use somente se o modelo configurado oferecer essa opção.</p>
                </div>
              </div>
              <div>
                <label class="label" for="additionalInstructions">Instruções adicionais</label>
                <textarea
                  id="additionalInstructions"
                  class="field"
                  rows="12"
                  v-model="settings.additionalInstructions"
                ></textarea>
                <p class="help-text">
                  Oriente o tom e o contexto da loja. Ao salvar, este texto também atualiza um
                  tópico automático na base de conhecimento; inclua apenas informações que podem ser
                  usadas nas respostas aos clientes.
                </p>
              </div>
              <div>
                <div class="message-label-row footer-label-row">
                  <label class="label" for="automaticReplyFooter">
                    Rodapé das mensagens automáticas
                  </label>
                  <button
                    class="generate-message-button"
                    type="button"
                    aria-label="Melhorar rodapé com IA"
                    title="Melhorar com IA"
                    :disabled="improvingFooter || busy"
                    @click="improveFooter"
                  >
                    <RefreshCw v-if="improvingFooter" :size="16" class="spin" />
                    <Sparkles v-else :size="16" />
                  </button>
                </div>
                <textarea
                  id="automaticReplyFooter"
                  class="field"
                  rows="3"
                  v-model="settings.automaticReplyFooter"
                  maxlength="500"
                  placeholder="Digite o texto do rodapé"
                ></textarea>
                <p class="help-text">
                  A IA usa o texto acima e as Instruções adicionais para sugerir um rodapé. Revise e
                  salve. O rodapé aparece nas respostas da IA e nos avisos automáticos de
                  encaminhamento e inatividade.
                </p>
                <p v-if="footerImprovementError" class="message-generation-error" role="alert">
                  {{ footerImprovementError }}
                </p>
              </div>
              <div>
                <label class="label">Quando não houver resposta confiável</label>
                <select class="field" v-model="settings.noAnswerAction">
                  <option value="CLARIFY_THEN_HANDOFF">Esclarecer uma vez e encaminhar</option>
                  <option value="HANDOFF">Encaminhar imediatamente</option>
                </select>
                <p class="help-text">
                  Define como a IA age quando não encontra informação suficiente na base.
                </p>
              </div>
            </div>
            <div v-if="settings" class="panel settings-card settings-human">
              <h2 class="font-extrabold text-lg flex gap-2 items-center">
                <Hand :size="20" />
                Atendimento humano
              </h2>
              <div class="grid sm:grid-cols-2 gap-3">
                <div>
                  <label class="label">Comandos para assumir</label>
                  <textarea
                    class="field"
                    rows="3"
                    :value="settings.commandAssume.join('\n')"
                    @input="
                      settings.commandAssume = ($event.target as HTMLTextAreaElement).value.split(
                        '\n',
                      )
                    "
                  ></textarea>
                  <p class="help-text">
                    Um comando por linha, por exemplo /assumir. No celular, envie como resposta a
                    uma mensagem do cliente.
                  </p>
                </div>
                <div>
                  <label class="label">Comandos para encerrar</label>
                  <textarea
                    class="field"
                    rows="3"
                    :value="settings.commandClose.join('\n')"
                    @input="
                      settings.commandClose = ($event.target as HTMLTextAreaElement).value.split(
                        '\n',
                      )
                    "
                  ></textarea>
                  <p class="help-text">
                    Um comando por linha. Não repita comandos usados para assumir.
                  </p>
                </div>
              </div>
              <div v-for="f in humanMessageFields" :key="f.key">
                <div class="message-label-row">
                  <label class="label" :for="f.key">{{ f.label }}</label>
                  <button
                    class="generate-message-button"
                    type="button"
                    :aria-label="`Gerar ${f.label} com IA`"
                    title="Gerar com IA"
                    :disabled="!!generatingMessage"
                    @click="generateMessage(f.key)"
                  >
                    <RefreshCw v-if="generatingMessage === f.key" :size="16" class="spin" />
                    <Sparkles v-else :size="16" />
                  </button>
                </div>
                <textarea
                  :id="f.key"
                  class="field"
                  rows="2"
                  v-model="settings[f.key]"
                  maxlength="1000"
                ></textarea>
                <p class="help-text">{{ f.help }}</p>
                <p
                  v-if="messageGenerationErrors[f.key]"
                  class="message-generation-error"
                  role="alert"
                >
                  {{ messageGenerationErrors[f.key] }}
                </p>
              </div>
              <div>
                <label class="label">Inatividade (1–168 horas)</label>
                <input
                  class="field"
                  type="number"
                  min="1"
                  max="168"
                  v-model.number="settings.inactivityHours"
                />
                <p class="help-text">
                  Após esse prazo sem resposta do cliente, enviamos um aviso; após mais um prazo
                  igual, encerramos.
                </p>
              </div>
            </div>
          </div>
          <div class="flex justify-end mt-6">
            <button class="btn" :disabled="busy" @click="saveSettings">
              <Check :size="17" class="inline mr-1" />
              Salvar configurações
            </button>
          </div>
        </div>
      </section>
    </main>
  </div>
  <InstallPrompt />
</template>
