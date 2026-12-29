<script setup lang="ts">
import { badge, mask, type Game } from '../lib/model';
defineProps<{ game: Game; caption?: string; compact?: boolean }>();
</script>
<template>
  <view class="duel" :class="{ compact }">
    <view class="side"
      ><image mode="aspectFit" :src="badge(game.home)" /><text>{{ game.home.teamName }}</text></view
    >
    <view
      ><view class="points">{{ mask(game) }}</view
      ><view v-if="caption" class="caption">{{ caption }}</view></view
    >
    <view class="side away"
      ><image mode="aspectFit" :src="badge(game.away)" /><text>{{ game.away.teamName }}</text></view
    >
  </view>
</template>
<style scoped>
.caption {
  font-size: 13px;
  font-weight: 500;
  margin-top: 3px;
}
.compact .side {
  flex-direction: row;
  justify-content: center;
  font-size: 14px;
  gap: 4px;
}
.compact .side image {
  width: 36px;
  height: 40px;
}
.compact .away {
  flex-direction: row-reverse;
}
.compact .points {
  font-size: 35px;
  padding: 0 8px;
}
@media (max-width: 360px) {
  .compact .points {
    font-size: 27px;
  }
  .compact .side image {
    width: 25px;
  }
  .compact .side {
    font-size: 12px;
  }
}
</style>
