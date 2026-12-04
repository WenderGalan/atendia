import { ref, type Ref } from 'vue';

export type DictationField = 'question' | 'notes' | 'answer';

export function useDictation(
  draftQuestion: Ref<string>,
  draftNotes: Ref<string>,
  topicAnswer?: Ref<string>,
) {
  const targets: Record<DictationField, { value: Ref<string>; maxLength: number } | undefined> = {
    question: { value: draftQuestion, maxLength: 500 },
    notes: { value: draftNotes, maxLength: 3000 },
    answer: topicAnswer ? { value: topicAnswer, maxLength: 6000 } : undefined,
  };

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
        const target = targets[field];
        if (!target) continue;
        target.value.value = (
          target.value.value.trimEnd() +
          (target.value.value.trim() ? ' ' : '') +
          transcript
        ).slice(0, target.maxLength);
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

  return {
    SpeechRecognitionClass,
    dictationField,
    dictationStopping,
    dictationError,
    cancelDictation,
    toggleDictation,
  };
}
