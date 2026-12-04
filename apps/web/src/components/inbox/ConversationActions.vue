<script setup lang="ts">
import { CheckCircle2, Hand, Trash2 } from 'lucide-vue-next';
import { useAppContext } from '@/composables/appContext';

defineProps<{
  simulation: boolean;
  conversationState: string;
  simulationState?: string;
  busy: boolean;
}>();

const { changeSimulationState, clearSimulation, requestStateChange } = useAppContext();
</script>

<template>
  <button
    v-if="simulation && simulationState === 'WAITING_HUMAN'"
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
    v-if="simulation && simulationState === 'WAITING_HUMAN'"
    class="btn btn-soft conversation-action"
    :disabled="busy"
    aria-label="Assumir e encerrar simulação"
    title="Assumir e encerrar simulação"
    @click="changeSimulationState('close')"
  >
    <CheckCircle2 :size="17" />
    <span class="action-label">Encerrar</span>
  </button>
  <button
    v-if="simulation && simulationState === 'HUMAN'"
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
    v-if="simulation"
    class="btn btn-danger conversation-action"
    :disabled="busy"
    aria-label="Limpar simulação"
    title="Limpar simulação"
    @click="clearSimulation"
  >
    <Trash2 :size="17" />
    <span class="action-label">Limpar</span>
  </button>

  <button
    v-if="!simulation && conversationState !== 'HUMAN'"
    class="btn conversation-action"
    :disabled="busy"
    aria-label="Assumir atendimento"
    title="Assumir atendimento"
    @click="requestStateChange('takeover')"
  >
    <Hand :size="17" />
    <span class="action-label">Assumir</span>
    <span class="action-tooltip" aria-hidden="true">Assumir atendimento</span>
  </button>
  <button
    v-if="!simulation && conversationState === 'HUMAN'"
    class="btn btn-soft conversation-action"
    :disabled="busy"
    aria-label="Encerrar atendimento"
    title="Encerrar atendimento"
    @click="requestStateChange('close')"
  >
    <CheckCircle2 :size="17" />
    <span class="action-label">Encerrar</span>
    <span class="action-tooltip" aria-hidden="true">Encerrar atendimento</span>
  </button>
  <button
    v-if="!simulation && conversationState === 'WAITING_HUMAN'"
    class="btn btn-soft conversation-action"
    :disabled="busy"
    aria-label="Assumir e encerrar atendimento"
    title="Assumir e encerrar atendimento"
    @click="requestStateChange('close')"
  >
    <CheckCircle2 :size="17" />
    <span class="action-label">Encerrar</span>
    <span class="action-tooltip" aria-hidden="true">Assumir e encerrar atendimento</span>
  </button>
</template>
