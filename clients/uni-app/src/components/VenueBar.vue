<script setup lang="ts">
import { copy } from '../lib/page';
defineProps<{ venue?: string | null }>();
</script>
<template>
  <button class="venue" @tap="venue && copy(venue)">
    <image src="/static/map-pin.svg" mode="aspectFit" /><text class="grow">{{
      venue || '场馆待公布'
    }}</text
    ><text v-if="venue" class="small">复制场馆 〉</text>
  </button>
</template>
