<script setup lang="ts">
import InboxChatList from '@/components/inbox/InboxChatList.vue';
import InboxChatArea from '@/components/inbox/InboxChatArea.vue';
</script>

<template>
  <section
    class="three-col grid flex-1 min-h-0"
    style="grid-template-columns: minmax(260px, 320px) minmax(360px, 1fr)"
  >
    <InboxChatList />
    <InboxChatArea />
  </section>
</template>
