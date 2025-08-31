<script setup>
  // 顶层仅渲染路由出口，由路由控制首页与工具页
</script>

<template>
  <main>
    <router-view />
  </main>
</template>

<style>
  /* 全局样式，确保文字可见 */
  body {
    font-family: Arial, sans-serif;
    color: #333;
    background-color: #f5f5f5;
  }
  
  main {
    padding: 1rem;
  }
</style>
