<!--
 * @Version    : v1.00
 * @Author     : Wang Chao
 * @Date       : 2025-02-27
 * @desc       : 工具箱首页（路由菜单入口）
-->
<script setup>
  import { useRouter } from 'vue-router';
  import { ROUTE_NAME } from '@/router/index.js';
  import { useI18n } from 'vue-i18n';

  // 国际化
  const { t } = useI18n();

  const router = useRouter();

  // 菜单项定义：后续可扩展多个工具功能
  const tools = [
    {
      key: 'markdown',
      title: 'Markdown',
      desc: '侧边栏 Markdown 预览与编辑',
      routeName: ROUTE_NAME.MARKDOWN,
    },
    {
      key: 'jsonSplit',
      title: 'JSON 拆分',
      desc: '从文本列解析 JSON 并批量写入多列',
      routeName: ROUTE_NAME.JSON_SPLIT,
    },
    {
      key: 'findReplace',
      title: '查找替换',
      desc: '支持简易/正则/字典三种替换模式',
      routeName: ROUTE_NAME.FIND_REPLACE,
    },
  ];

  // 进入具体工具页
  function go(name) {
    try {
      router.push({ name });
    } catch (error) {
      console.error('[Home.go] route error:', error);
    }
  }

  // 调试用：打印工具列表到控制台
  console.log('工具列表:', tools);
</script>

<template>
  <div class="home">
    <header class="home-header">
      <h2>工具箱</h2>
      <p class="subtitle">将多功能聚合于一处，提升工作效率</p>
    </header>

    <section class="tool-list">
      <div
        v-for="item in tools"
        :key="item.key"
        class="tool-card"
        @click="go(item.routeName)"
        role="button"
        tabindex="0"
      >

        <div class="tool-title">{{ item.title }}</div>
        <div class="tool-desc">{{ item.desc }}</div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home {
  padding: 16px;
  color: #333;
  background-color: #f5f5f5;
}
.home-header {
  margin-bottom: 12px;
}
.home-header h2 {
  font-size: 18px;
  font-weight: bold;
  margin-bottom: 4px;
}
.subtitle {
  color: #666;
  font-size: 12px;
}
.tool-list {
  display: grid;
  grid-template-columns: 1fr;
  gap: 12px;
  margin-top: 16px;
}
.tool-card {
  background: #fff;
  border: 1px solid #e5e6eb;
  border-radius: 8px;
  padding: 12px;
  cursor: pointer;
  transition: all .2s ease;
}
.tool-card:hover {
  border-color: #0442d2;
  box-shadow: 0 2px 8px rgba(4,66,210,.12);
}
.tool-title {
  font-size: 14px;
  font-weight: 600;
  color: #1d2129;
}
.tool-desc {
  font-size: 12px;
  color: #4e5969;
  margin-top: 4px;
}
.debug-info {
  font-size: 10px;
  color: red;
  margin-bottom: 4px;
}
</style>