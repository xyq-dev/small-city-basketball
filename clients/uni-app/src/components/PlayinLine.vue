<script setup lang="ts">
import { short, dayOf, timeOf, mask, type Playin, type Game } from '../lib/model';
import { slotNote } from '../lib/schedule';
defineProps<{ slot: Playin; game?: Game }>();
defineEmits(['choose']);
</script>
<template>
  <button class="line playin" :disabled="!game" @tap="game && $emit('choose', game)">
    <view class="grow">
      <view class="small">
        {{ slot.officialOrder ? '第' + slot.officialOrder + '场' : slot.slotCode }} · 附加赛 ·
        {{ short(dayOf(game || slot)) }} {{ timeOf(game || slot) }} ·
        {{ game?.courtName || slot.courtName }}
      </view>
      <view
        >{{ game?.home.teamName || slot.home?.teamName || slot.homeSourceLabel }}
        {{ game ? mask(game) : 'VS' }}
        {{ game?.away.teamName || slot.away?.teamName || slot.awaySourceLabel }}</view
      >
    </view>
    <text class="small">{{
      game && slot.status !== 'FINAL' ? '查看比赛 〉' : slotNote(slot)
    }}</text>
  </button>
</template>
<style scoped>
.playin {
  text-align: left;
  padding: 10px 0;
  overflow-wrap: anywhere;
}
.playin[disabled] {
  opacity: 1;
  color: inherit;
}
.playin > .small {
  max-width: 28%;
  text-align: right;
}
</style>
