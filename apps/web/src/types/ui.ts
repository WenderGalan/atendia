import type { Component } from 'vue';

export type ActionSheetItem = {
  key: string;
  label: string;
  icon?: Component;
  danger?: boolean;
  disabled?: boolean;
  hint?: string;
};

export type MessageVariable = {
  token: string;
  label: string;
  sample: string;
};
