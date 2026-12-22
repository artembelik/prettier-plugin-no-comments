<script setup lang="ts">
/** The visitor's display name. */
const { name } = defineProps<{ name: string }>();
</script>

<template>
  <!-- prettier-ignore -->
  <h1  class="title">Welcome<!-- keep -->!</h1>
  <p :title="name">Hello, {{ name }}!</p>
</template>

<style scoped>
.title {
  color: teal;
}
</style>
