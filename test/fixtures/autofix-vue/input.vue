<script setup lang="ts">
/** The visitor's display name. */
const { name } = defineProps<{ name: string }>(); // delete embedded
</script>

<template>
  <!-- prettier-ignore -->
  <h1  class="title">Welcome<!-- keep -->!</h1>
  <!-- delete -->
  <p :title="name /* delete embedded */">Hello, {{ name }}!</p>
</template>

<style scoped>
.title {
  /* delete embedded */
  color: teal;
}
</style>
