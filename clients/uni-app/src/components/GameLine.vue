<script setup lang="ts">
import { isLive, mask, stage, status, timeOf, type Game } from '../lib/model';
defineProps<{ game: Game; selected?: boolean }>();
defineEmits(['choose']);
</script>
<template>
  <button class="line" :class="{ 'selected-row': selected }" @tap="$emit('choose')">
    <view class="tip"
      >{{ timeOf(game) }}<view class="small">{{ stage(game) }}</view></view
    >
    <text class="pair">{{ game.home.teamName }}</text
    ><text class="score" :class="{ muted: !game.score }">{{ mask(game) }}</text
    ><text class="pair">{{ game.away.teamName }}</text>
    <text class="small" :class="{ 'text-live': isLive(game) }">{{ status(game) }}</text>
  </button>
</template>
