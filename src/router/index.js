/*
 * @Version    : v1.00
 * @Author     : Wang Chao
 * @Date       : 2025-02-27
 * @desc       : 路由配置（工具箱首页 + 各功能页）。使用 Hash 路由，适配 iframe/插件环境。
 */
import { createRouter, createWebHashHistory } from 'vue-router';

// 路由常量，避免魔法字符串
export const ROUTE_NAME = Object.freeze({
  HOME: 'Home',
  MARKDOWN: 'Markdown',
  JSON_SPLIT: 'JsonSplit', // 新增：JSON 拆分
  FIND_REPLACE: 'FindReplace', // 新增：查找替换
});

// 按需导入页面组件
const Home = () => import('@/views/Home.vue');
const Markdown = () => import('@/views/Form.vue');
const JsonSplit = () => import('@/views/JsonSplit.vue'); // 新增：JSON 拆分页面
const FindReplace = () => import('@/views/FindReplace.vue'); // 新增：查找替换页面

// 路由表
const routes = [
  {
    path: '/',
    name: ROUTE_NAME.HOME,
    component: Home,
    meta: { title: '工具箱' },
  },
  {
    path: '/markdown',
    name: ROUTE_NAME.MARKDOWN,
    component: Markdown,
    meta: { title: 'Markdown' },
  },
  {
    path: '/json-split',
    name: ROUTE_NAME.JSON_SPLIT,
    component: JsonSplit,
    meta: { title: 'JSON 拆分' },
  },
  {
    path: '/find-replace',
    name: ROUTE_NAME.FIND_REPLACE,
    component: FindReplace,
    meta: { title: '查找替换' },
  },
];

// 创建路由实例
const router = createRouter({
  history: createWebHashHistory(),
  routes,
  scrollBehavior() {
    return { top: 0 };
  },
});

router.beforeEach((to, _from, next) => {
  try {
    const title = (to.meta && to.meta.title) || 'Toolbox';
    if (title) document.title = title;
  } catch (error) {
    console.error('[router.beforeEach] error:', error);
  }
  next();
});

export default router;