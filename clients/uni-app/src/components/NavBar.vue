<script setup lang="ts">
import { back } from '../lib/page';
defineProps<{ title: string; parent?: string }>();
</script>
<template>
  <view class="head"
    ><view class="nav">
      <button class="back" aria-label="返回" @tap="back(parent)">
        <image src="/static/chevron-left.svg" mode="aspectFit" />
      </button>
      {{ title }}</view
    ></view
  >
</template>
