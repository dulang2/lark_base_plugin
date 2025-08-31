<!--
 * @Version    : v1.00
 * @Author     : itchaox
 * @Date       : 2023-09-26 15:10
 * @LastAuthor : Wang Chao
 * @LastTime   : 2025-02-27 06:39
 * @desc       : 主要页面
-->
<script setup>
  import { ref, computed, watch, onMounted, onUnmounted } from 'vue';
  import { bitable } from '@lark-base-open/js-sdk';
  import { marked } from 'marked';
  import 'highlight.js/styles/github.css';
  import hljs from 'highlight.js';
  import { ArrowUp, ArrowDown, ArrowLeft, ArrowRight, House } from '@element-plus/icons-vue'; // 使用 Element Plus 图标，替换自定义 SVG 箭头；新增 House 统一返回按钮
  import { ElMessage } from 'element-plus';
  // 路由：返回首页
  import { useRouter } from 'vue-router';
  import { ROUTE_NAME } from '@/router/index.js';

  // 国际化
  import { useI18n } from 'vue-i18n';
  const { t } = useI18n();

  // 主题常量：统一管理品牌色，避免魔法数字
  const THEME_PRIMARY = '#0442d2';
  // 路由实例
  const router = useRouter();

  // 返回首页（带 try...catch，避免异常中断）
  const goHome = () => {
    try {
      router.push({ name: ROUTE_NAME.HOME });
    } catch (error) {
      console.error('[goHome] navigate error:', error);
      ElMessage.error('返回首页失败');
    }
  };

  // 配置 marked
  marked.setOptions({
    highlight: function(code, lang) {
      if (lang && hljs.getLanguage(lang)) {
        return hljs.highlight(code, { language: lang }).value;
      }
      return hljs.highlightAuto(code).value;
    },
    breaks: true, // 支持 GitHub 风格的换行
  });

  // 常量：字段类型 - 文本
  // 注意：根据 lark-help 文档，文本类型为 1，避免直接使用魔法数字
  const TEXT_FIELD_TYPE = 1;

  // [移除] JSON 拆分功能相关常量与状态（已迁移至独立页面 JsonSplit.vue）

  // [移除] 宽松 JSON 解析与文本提取函数（仅 JSON 拆分使用，已迁移至 JsonSplit.vue）

  // [移除] JSON 拆分辅助函数与监听（已迁移至 JsonSplit.vue）
  const databaseId = ref();
  const viewId = ref();

  const base = bitable.base;

  // 当前点击字段id/名称/类型、记录id
  const currentFieldId = ref();
  const currentFieldName = ref('');
  const currentFieldType = ref();
  const recordId = ref();

  // 当前所处数据表/视图名称（用于展示上下文）
  const currentTableName = ref('');
  const currentViewName = ref('');

  // 可编辑性与字段是否为文本类型
  const isEditable = ref(false);
  const isTextField = ref(false);

  // 内容状态
  const currentValue = ref();
  const renderedMarkdown = ref('');
  const editContent = ref('');

  // 预览/编辑 Tab，默认预览
  const activeTab = ref('preview');

  // 当前单元格位置信息（预留：若需拓展基于行列索引的逻辑）
  const currentPosition = ref({
    rowIndex: 0,
    columnIndex: 0,
  });

  // 计算是否允许保存（权限 + 文本字段 + 已选择单元格）
  const canSave = computed(() => {
    return (
      isEditable.value &&
      isTextField.value &&
      !!currentFieldId.value &&
      !!recordId.value
    );
  });

  // 封装：根据 id 刷新上下文信息（表/视图/字段名称与类型、内容）
  // 设计说明：集中数据获取，避免在多个事件中重复编写逻辑，便于维护
  async function refreshContextByIds(tableId, viewIdParam, fieldIdParam, recordIdParam) {
    try {
      if (!tableId || !viewIdParam) return;
      const table = await base.getTable(tableId);
      const view = await table.getViewById(viewIdParam);
      currentTableName.value = await table.getName();
      currentViewName.value = await view.getName();

      // [删除] 原先用于 JSON 拆分的字段列表刷新，已不再需要
      // await refreshTextFieldList(table, view);

      if (fieldIdParam) {
        // 获取字段元信息，识别字段名称与类型
        const fieldMeta = await table.getFieldMetaById(fieldIdParam);
        currentFieldName.value = fieldMeta?.name || '';
        currentFieldType.value = fieldMeta?.type;
        isTextField.value = currentFieldType.value === TEXT_FIELD_TYPE;
      } else {
        currentFieldName.value = '';
        currentFieldType.value = undefined;
        isTextField.value = false;
      }

      if (fieldIdParam && recordIdParam) {
        // 拉取当前单元格的值
        const cellValue = await table.getCellValue(fieldIdParam, recordIdParam);
        const newText = cellValue && cellValue[0]?.text ? cellValue[0].text : '';
        if (newText !== currentValue.value) {
          currentValue.value = newText;
          editContent.value = newText; // 写入模式下的初始值与当前值同步
        }
      }
    } catch (error) {
      console.error('[refreshContextByIds] error:', error);
    }
  }

  // 处理按钮导航
  async function handleButtonNavigation(direction) {
    console.log('[handleButtonNavigation] 开始导航:', direction);
    
    if (!currentFieldId.value || !recordId.value) {
      console.warn('[handleButtonNavigation] 缺少必要参数:', { currentFieldId: currentFieldId.value, recordId: recordId.value });
      ElMessage.warning(t('tips.selectFirst'));
      return;
    }

    try {
      const table = await base.getActiveTable();
      if (!table) {
        console.error('[handleButtonNavigation] 无法获取当前表格');
        ElMessage.error(t('tips.noTable'));
        return;
      }

      const view = await table.getActiveView();
      if (!view) {
        console.error('[handleButtonNavigation] 无法获取当前视图');
        ElMessage.error(t('tips.noView'));
        return;
      }

      const records = await view.getVisibleRecordIdList();
      const fields = await view.getVisibleFieldIdList();
      
      console.log('[handleButtonNavigation] 当前状态:', {
        direction,
        currentRecordId: recordId.value,
        currentFieldId: currentFieldId.value,
        totalRecords: records.length,
        totalFields: fields.length
      });

      const currentRecordIndex = records.indexOf(recordId.value);
      const currentFieldIndex = fields.indexOf(currentFieldId.value);
      
      if (currentRecordIndex === -1 || currentFieldIndex === -1) {
        console.error('[handleButtonNavigation] 当前位置无效:', { currentRecordIndex, currentFieldIndex });
        ElMessage.error('当前位置无效，请重新选择单元格');
        return;
      }

      let newRecordId = recordId.value;
      let newFieldId = currentFieldId.value;

      switch (direction) {
        case 'up':
          if (currentRecordIndex > 0) {
            newRecordId = records[currentRecordIndex - 1];
            console.log('[handleButtonNavigation] 向上导航:', currentRecordIndex, '->', currentRecordIndex - 1);
          } else {
            console.log('[handleButtonNavigation] 已在第一行，无法向上');
            ElMessage.info('已在第一行');
            return;
          }
          break;
        case 'down':
          if (currentRecordIndex < records.length - 1) {
            newRecordId = records[currentRecordIndex + 1];
            console.log('[handleButtonNavigation] 向下导航:', currentRecordIndex, '->', currentRecordIndex + 1);
          } else {
            console.log('[handleButtonNavigation] 已在最后一行，无法向下');
            ElMessage.info('已在最后一行');
            return;
          }
          break;
        case 'left':
          if (currentFieldIndex > 0) {
            newFieldId = fields[currentFieldIndex - 1];
            console.log('[handleButtonNavigation] 向左导航:', currentFieldIndex, '->', currentFieldIndex - 1);
          } else {
            console.log('[handleButtonNavigation] 已在第一列，无法向左');
            ElMessage.info('已在第一列');
            return;
          }
          break;
        case 'right':
          if (currentFieldIndex < fields.length - 1) {
            newFieldId = fields[currentFieldIndex + 1];
            console.log('[handleButtonNavigation] 向右导航:', currentFieldIndex, '->', currentFieldIndex + 1);
          } else {
            console.log('[handleButtonNavigation] 已在最后一列，无法向右');
            ElMessage.info('已在最后一列');
            return;
          }
          break;
      }

      // 执行导航（插件内导航，不依赖宿主选择能力）
      console.log('[handleButtonNavigation] 执行导航到:', { newRecordId, newFieldId });
      try {
        // 直接更新插件内部的当前选中上下文
        recordId.value = newRecordId;
        currentFieldId.value = newFieldId;
        await refreshContextByIds(databaseId.value, viewId.value, newFieldId, newRecordId);
        console.log('[handleButtonNavigation] 导航完成 (插件内)');
      } catch (selectError) {
        console.error('[handleButtonNavigation] 导航失败:', selectError);
        ElMessage.error(t('tips.navigationError'));
      }
      
    } catch (error) {
      console.error('[handleButtonNavigation] 导航错误:', error);
      ElMessage.error('导航失败: ' + error.message);
    }
  }

  onMounted(async () => {
    // 初始化：检测可编辑性、注册键盘监听
    try {
      isEditable.value = await base.isEditable();

      // 初始化当前选择上下文（防止首次进入未触发 selection 事件）
      const selection = await base.getSelection();
      databaseId.value = selection.tableId;
      viewId.value = selection.viewId;
      currentFieldId.value = selection.fieldId;
      recordId.value = selection.recordId;
      await refreshContextByIds(selection.tableId, selection.viewId, selection.fieldId, selection.recordId);
    } catch (error) {
      console.error('[onMounted] init error:', error);
    }

    // 添加键盘事件监听
    window.addEventListener('keydown', handleKeyNavigation);
  });

  onUnmounted(() => {
    // 移除键盘事件监听
    window.removeEventListener('keydown', handleKeyNavigation);
  });

  // 处理键盘导航
  async function handleKeyNavigation(event) {
    if (!currentFieldId.value || !recordId.value) return;

    try {
      const table = await base.getActiveTable();
      if (!table) return;
      
      const view = await table.getActiveView();
      if (!view) return;
      
      const records = await view.getVisibleRecordIdList();
      const fields = await view.getVisibleFieldIdList();

      const currentRecordIndex = records.indexOf(recordId.value);
      const currentFieldIndex = fields.indexOf(currentFieldId.value);

      let newRecordId = recordId.value;
      let newFieldId = currentFieldId.value;

      switch (event.key) {
        case 'ArrowUp':
          if (currentRecordIndex > 0) newRecordId = records[currentRecordIndex - 1];
          break;
        case 'ArrowDown':
          if (currentRecordIndex < records.length - 1) newRecordId = records[currentRecordIndex + 1];
          break;
        case 'ArrowLeft':
          if (currentFieldIndex > 0) newFieldId = fields[currentFieldIndex - 1];
          break;
        case 'ArrowRight':
          if (currentFieldIndex < fields.length - 1) newFieldId = fields[currentFieldIndex + 1];
          break;
        default:
          return;
      }

      // 更新选择（插件内导航，不依赖宿主选择能力）
      if (newRecordId !== recordId.value || newFieldId !== currentFieldId.value) {
        try {
          recordId.value = newRecordId;
          currentFieldId.value = newFieldId;
          await refreshContextByIds(databaseId.value, viewId.value, newFieldId, newRecordId);
        } catch (error) {
          console.error('[handleKeyNavigation] 导航错误:', error);
          ElMessage.error(t('tips.navigationError'));
        }
      }
    } catch (error) {
      console.error('[handleKeyNavigation] 键盘导航错误:', error);
    }
  }



  // 监听当前值变化，更新 markdown 渲染
  watch(currentValue, (newValue) => {
    if (newValue) {
      renderedMarkdown.value = marked(newValue);
    } else {
      renderedMarkdown.value = '';
    }
  });

  // 保存当前编辑内容到单元格
  async function saveCurrentValue() {
    try {
      if (!currentFieldId.value || !recordId.value) {
        ElMessage.warning(t('tips.noCellSelected'));
        return;
      }
      if (!isEditable.value) {
        ElMessage.error(t('tips.noPermission'));
        return;
      }
      if (!isTextField.value) {
        ElMessage.warning(t('tips.notTextField'));
        return;
      }

      const table = await base.getTable(databaseId.value);
      // 写入文本值
      const ok = await table.setCellValue(currentFieldId.value, recordId.value, editContent.value || '');
      if (ok) {
        currentValue.value = editContent.value || '';
        activeTab.value = 'preview';
        ElMessage.success(t('tips.saveSuccess'));
      } else {
        ElMessage.error(t('tips.saveFailed'));
      }
    } catch (error) {
      console.error('[saveCurrentValue] error:', error);
      ElMessage.error(t('tips.saveFailed'));
    }
  }

  // 选择变化事件：从事件中拿到 table/view/field/record，并同步上下文
  base.onSelectionChange(async (event) => {
    try {
      // 获取点击的字段id和记录id
      currentFieldId.value = event.data.fieldId;
      recordId.value = event.data.recordId;

      // 获取当前数据表和视图
      databaseId.value = event.data.tableId;
      viewId.value = event.data.viewId;

      await refreshContextByIds(databaseId.value, viewId.value, currentFieldId.value, recordId.value);
    } catch (error) {
      console.error('[onSelectionChange] error:', error);
    }
  });
</script>

<template>
  <div class="main">

    <div class="markdown-section">
      <div class="section-header">
        <div class="header-left">
          <!-- 返回首页按钮：统一使用房子图标 -->
          <el-button
            class="back-btn"
            aria-label="back"
            @click="goHome"
            :icon="House"
            circle
            size="small"
          />
          <div class="section-title">{{ $t('label.current') }}</div>
        </div>
        <div class="navigation-buttons">
          <!-- 水平排列：Element Plus 按钮组 + 独立 Tooltip；局部覆盖主题色 -->
          <el-button-group class="arrows-inline" :style="{ '--el-color-primary': THEME_PRIMARY }">
            <el-tooltip content="向左" placement="top">
              <el-button circle type="primary" plain size="small" :icon="ArrowLeft" aria-label="left" @click="handleButtonNavigation('left')" />
            </el-tooltip>
            <el-tooltip content="向上" placement="top">
              <el-button circle type="primary" plain size="small" :icon="ArrowUp" aria-label="up" @click="handleButtonNavigation('up')" />
            </el-tooltip>
            <el-tooltip content="向下" placement="top">
              <el-button circle type="primary" plain size="small" :icon="ArrowDown" aria-label="down" @click="handleButtonNavigation('down')" />
            </el-tooltip>
            <el-tooltip content="向右" placement="top">
              <el-button circle type="primary" plain size="small" :icon="ArrowRight" aria-label="right" @click="handleButtonNavigation('right')" />
            </el-tooltip>
          </el-button-group>
        </div>
      </div>

      <div class="meta-info">
        <span class="meta-item">{{ currentTableName }}</span>
        <span class="meta-sep">/</span>
        <span class="meta-item">{{ currentViewName }}</span>
        <span class="meta-sep">/</span>
        <span class="meta-item">{{ currentFieldName || $t('placeholder.field') }}</span>
      </div>

      <!-- Markdown 编辑/预览 Tab -->
      <el-tabs v-model="activeTab" type="border-card" class="md-tabs">
        <el-tab-pane :label="$t('label.preview')" name="preview">
          <div class="markdown-content" v-html="renderedMarkdown"></div>
          <div v-if="!renderedMarkdown" class="empty-content">
            {{ $t('placeholder.noContent') }}
          </div>
        </el-tab-pane>
        <el-tab-pane :label="$t('label.write')" name="write">
          <el-alert
            v-if="!isTextField"
            type="warning"
            :closable="false"
            show-icon
            class="alert-margin"
            :title="$t('tips.notTextField')"
          />
          <el-input
            type="textarea"
            v-model="editContent"
            :rows="10"
            :placeholder="$t('placeholder.edit')"
            :disabled="!isTextField"
          />
          <div class="actions">
            <el-button type="primary" :disabled="!canSave" @click="saveCurrentValue">{{ $t('button.save') }}</el-button>
          </div>
        </el-tab-pane>
      </el-tabs>
    </div>

    <!-- [删除] Markdown 页面内嵌的 JSON 拆分模块。该功能已迁移到独立页面 JsonSplit.vue。 -->

  </div>
</template>

<style scoped>
  .main {
    font-weight: normal;
  }



  .markdown-section {
    margin-top: 20px;
    border: 1px solid #e0e0e0;
    border-radius: 12px; /* 调整圆角更柔和 */
    overflow: hidden;
    background: #fff; /* 卡片化背景 */
    box-shadow: 0 4px 20px rgba(0, 0, 0, 0.06); /* 柔和阴影 */
    transition: box-shadow .2s ease;
  }

  .markdown-section:hover {
    box-shadow: 0 8px 28px rgba(0, 0, 0, 0.08);
  }

  .section-header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    padding: 12px 16px;
    border-bottom: 1px solid #eef0f3; /* 更浅的分隔线 */
    background: linear-gradient(180deg, #fafbfd 0%, #f7f8fa 100%);
  }

  /* 左侧区域：返回按钮 + 标题 */
  .header-left {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* 返回按钮（实心左箭头） */
  .back-btn {
    width: 30px;
    height: 30px;
    padding: 0;
    border: none;
    background: transparent;
    border-radius: 6px;
    cursor: pointer;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    transition: background-color .2s ease, transform .06s ease;
  }

  .back-btn:hover {
    background-color: rgba(0,0,0,0.06);
  }

  .back-btn:active {
    transform: translateY(1px);
  }


  .meta-info {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    font-size: 12px;
    color: #666;
    border-bottom: 1px solid #eef0f3;
    background-color: #fafafa;
  }
  .meta-item { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta-sep { color: #999; }

  /* Markdown Tabs */
  .md-tabs :deep(.el-tabs__header) {
    background: #fff;
  }
  
  .md-tabs :deep(.el-tabs__item) {
    font-weight: 500;
  }
  
  .md-tabs :deep(.el-tabs__item.is-active) {
    color: #0442d2;
  }
  
  .md-tabs :deep(.el-tabs__active-bar) {
    background-color: #0442d2;
  }
  
  /* Markdown 渲染区域 */
  .markdown-content {
    padding: 16px;
    line-height: 1.7; /* 更易读行高 */
    font-size: 14px;
    font-weight: 600; /* 更明显的权重 */
    color: #1f2329;
  }

  .navigation-buttons {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  /* 水平排列容器 */
  .arrows-inline {
    display: flex;
    flex-direction: row; /* 横向排布 */
    align-items: center;
    gap: 10px; /* 箭头之间的间距 */
  }

  /* 旧布局与按钮样式已废弃 */
  /* .keyboard-layout { ... } */
  /* .arrow-row { ... } */

  /* 旧的自定义 SVG 箭头样式已移除，统一使用 Element Plus 按钮与图标。 */
  .meta-info {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    font-size: 12px;
    color: #666;
    border-bottom: 1px solid #eef0f3;
    background-color: #fafafa;
  }
  .meta-item { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta-sep { color: #999; }

  /* Markdown Tabs */
  .md-tabs :deep(.el-tabs__header) {
    background: #fff;
  }
  
  .md-tabs :deep(.el-tabs__item) {
    font-weight: 500;
  }
  
  .md-tabs :deep(.el-tabs__item.is-active) {
    color: var(--el-color-primary, #0442d2);
  }
  
  .md-tabs :deep(.el-tabs__active-bar) {
    background-color: var(--el-color-primary, #0442d2);
  }

  /* Markdown 渲染区域（统一） */
  .markdown-content { padding: 16px; line-height: 1.7; font-size: 14px; color: #1f2329; }

  /* 按钮组横向排列与间距（Element Plus 按钮组默认无 gap，这里补充） */
  .arrows-inline :deep(.el-button) { margin-right: 8px; }
  .arrows-inline :deep(.el-button):last-child { margin-right: 0; }

  /* 为避免易错 CSS 嵌套，统一采用扁平选择器与 :deep */
  .meta-info {
    display: flex;
    align-items: center;
    gap: 6px;
    padding: 10px 16px;
    font-size: 12px;
    color: #666;
    border-bottom: 1px solid #eef0f3;
    background-color: #fafafa;
  }
  .meta-item { max-width: 40%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .meta-sep { color: #999; }

  /* Markdown Tabs */
  .md-tabs :deep(.el-tabs__header) {
    background: #fff;
  }
  
  .md-tabs :deep(.el-tabs__item) {
    font-weight: 500;
  }
  
  .md-tabs :deep(.el-tabs__item.is-active) {
    color: #0442d2;
  }
  
  .md-tabs :deep(.el-tabs__active-bar) {
    background-color: #0442d2;
  }
  
  /* Markdown 渲染区域 */
  .markdown-content {
    padding: 16px;
    line-height: 1.7; /* 更易读行高 */
    font-size: 14px;
    color: #1f2329;
  }
  
  .empty-content {
    padding: 16px;
    color: #909399;
    font-size: 13px;
  }
  
  /* 输入区域与操作区 */
  .alert-margin {
    margin: 12px 12px 0;
  }
  
  :deep(.el-textarea__inner) {
    font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, "Liberation Mono", "Courier New", monospace;
  }
  
  .actions {
    display: flex;
    justify-content: flex-end;
    padding: 12px 12px 16px;
  }
  
  /* Markdown 样式，模仿飞书云文档（扁平化选择器，避免嵌套语法引发编译错误） */
  :deep(.markdown-content) {
    font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, 'Noto Sans', sans-serif;
    line-height: 1.6;
    color: #1f2329;
  }
  
  :deep(.markdown-content h1),
  :deep(.markdown-content h2),
  :deep(.markdown-content h3),
  :deep(.markdown-content h4),
  :deep(.markdown-content h5),
  :deep(.markdown-content h6) {
    margin-top: 24px;
    margin-bottom: 16px;
    font-weight: 600;
    line-height: 1.25;
  }
  
  :deep(.markdown-content h1) {
    font-size: 2em;
    border-bottom: 1px solid #eaecef;
    padding-bottom: 0.3em;
  }
  
  :deep(.markdown-content h2) {
    font-size: 1.5em;
    border-bottom: 1px solid #eaecef;
    padding-bottom: 0.3em;
  }
  
  :deep(.markdown-content h3) {
    font-size: 1.25em;
  }
  
  :deep(.markdown-content p) {
    margin-top: 0;
    margin-bottom: 16px;
  }
  
  :deep(.markdown-content code) {
    padding: 0.2em 0.4em;
    margin: 0;
    font-size: 85%;
    background-color: rgba(27, 31, 35, 0.05);
    border-radius: 3px;
    font-family: 'SFMono-Regular', Consolas, 'Liberation Mono', Menlo, monospace;
  }
  
  :deep(.markdown-content pre) {
    padding: 16px;
    overflow: auto;
    font-size: 85%;
    line-height: 1.45;
    background-color: #f6f8fa;
    border-radius: 3px;
  }
  
  :deep(.markdown-content pre code) {
    padding: 0;
    margin: 0;
    background-color: transparent;
  }
  
  :deep(.markdown-content blockquote) {
    margin: 0;
    padding: 0 1em;
    color: #6a737d;
    border-left: 0.25em solid #dfe2e5;
  }
  
  :deep(.markdown-content ul),
  :deep(.markdown-content ol) {
    padding-left: 2em;
    margin-top: 0;
    margin-bottom: 16px;
  }
  
  :deep(.markdown-content table) {
    border-spacing: 0;
    border-collapse: collapse;
    margin-top: 0;
    margin-bottom: 16px;
  }
  
  :deep(.markdown-content table th),
  :deep(.markdown-content table td) {
    padding: 6px 13px;
    border: 1px solid #dfe2e5;
  }
  
  :deep(.markdown-content table tr) {
    background-color: #fff;
    border-top: 1px solid #c6cbd1;
  }
  
  :deep(.markdown-content table tr:nth-child(2n)) {
    background-color: #f6f8fa;
  }
  
  :deep(.markdown-content img) {
    max-width: 100%;
    box-sizing: border-box;
  }
  
  :deep(.markdown-content hr) {
    height: 0.25em;
    padding: 0;
    margin: 24px 0;
    background-color: #e1e4e8;
    border: 0;
  }
  
  /* 返回按钮（Element Plus 圆形按钮） */
  .back-btn {
    /* 使用 Element Plus 默认的按钮尺寸与样式，仅做轻量间距控制 */
    margin-right: 4px; /* 与标题留出间距 */
  }

  .back-btn:hover {
    /* 轻微的视觉反馈，避免与主题样式冲突 */
    filter: brightness(0.98);
  }

  .back-btn:active {
    transform: translateY(0); /* 使用 EL 内置按压效果，这里不额外位移 */
  }
</style>