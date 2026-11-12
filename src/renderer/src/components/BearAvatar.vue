<template>
  <div class="bear" :class="mood" :style="{ width: size + 'px', height: size + 'px' }">
    <span class="ear ear-l"></span>
    <span class="ear ear-r"></span>
    <span class="face">
      <span class="eye eye-l"></span>
      <span class="eye eye-r"></span>
      <span class="cheek cheek-l"></span>
      <span class="cheek cheek-r"></span>
      <span class="mouth"></span>
    </span>
    <span class="pencil" v-if="mood === 'focus'">✏️</span>
    <span class="zzz" v-if="mood === 'rest'">💤</span>
  </div>
</template>

<script setup lang="ts">
defineProps<{
  mood?: 'idle' | 'focus' | 'rest' | 'cheer' | 'doubt'
  size?: number
}>()
</script>

<style scoped>
.bear {
  position: relative;
  animation: bob 3s ease-in-out infinite;
}

.ear {
  position: absolute;
  width: 30%;
  height: 30%;
  border-radius: 50%;
  background: #b07a4a;
  top: 0;
  z-index: 0;
}

.ear-l {
  left: 4%;
}

.ear-r {
  right: 4%;
}

.face {
  position: absolute;
  inset: 12% 4% 0 4%;
  background: #e8b988;
  border-radius: 46%;
  z-index: 1;
}

.eye {
  position: absolute;
  width: 13%;
  height: 15%;
  background: #43301f;
  border-radius: 50%;
  top: 34%;
  transition: all 0.3s;
}

.eye-l {
  left: 26%;
}

.eye-r {
  right: 26%;
}

.cheek {
  position: absolute;
  width: 16%;
  height: 11%;
  background: #ff9d8f;
  opacity: 0.55;
  border-radius: 50%;
  top: 50%;
}

.cheek-l {
  left: 12%;
}

.cheek-r {
  right: 12%;
}

.mouth {
  position: absolute;
  width: 18%;
  height: 10%;
  border: 2px solid #43301f;
  border-top: none;
  border-radius: 0 0 45% 45%;
  top: 52%;
  left: 41%;
  transition: all 0.3s;
}

/* 心情变化 */
.bear.rest .eye {
  height: 3%;
  border-radius: 40%;
}

.bear.cheer .eye {
  height: 3%;
  background: transparent;
  border-top: 3px solid #43301f;
  border-radius: 50% 50% 0 0;
  top: 38%;
}

.bear.cheer .mouth {
  height: 16%;
  width: 24%;
  left: 38%;
}

.bear.doubt .mouth {
  border-radius: 40%;
  width: 10%;
  height: 8%;
  left: 45%;
}

.bear.focus .eye {
  height: 18%;
  top: 32%;
}

/* 专注时的铅笔 */
.pencil {
  position: absolute;
  right: -12%;
  bottom: 6%;
  font-size: 40%;
  animation: write 1.2s ease-in-out infinite;
  z-index: 2;
}

/* 休息时的呼噜 */
.zzz {
  position: absolute;
  right: -14%;
  top: -6%;
  font-size: 38%;
  animation: bob 2s ease-in-out infinite;
}

@keyframes write {
  0%,
  100% {
    transform: rotate(-12deg) translateY(0);
  }
  50% {
    transform: rotate(-4deg) translateY(-18%);
  }
}
</style>
