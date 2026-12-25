export function stageLabel(task: TranslationTask): string {
  if (task.finished)
    return (
      {
        success: '翻译完成',
        failed: '翻译失败',
        interrupted: '任务已中断',
        cancelled: '任务已取消',
      }[task.status] || task.status
    );
  const message = task.message || '';
  if (/translate|翻译段落/i.test(message)) return '翻译 · 段落处理';
  if (/save pdf|写入|生成译文/i.test(message)) return '导出 · 保存 PDF';
  if (/font|typeset|排版/i.test(message)) return '排版 · 字体与布局';
  if (/parse|layout|detect|解析/i.test(message)) return '解析 · 文档结构';
  if (/初始化|准备|连接|init|preprocess/i.test(message)) return '准备 · 初始化引擎';
  if (/资源|模型|校验|加载|warmup|download/i.test(message)) return '准备 · 加载本地资源';
  if (/冷却|重试/i.test(message)) return '翻译 · 等待服务重试';
  return message || '准备 · 等待引擎';
}
