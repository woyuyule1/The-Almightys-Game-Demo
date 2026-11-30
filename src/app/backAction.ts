/** 应用内的屏幕 */
export type Screen = 'menu' | 'rules' | 'naming' | 'game' | 'exit' | 'achievements' | 'talents' | 'history';

/**
 * 系统返回（Android 返回键 / 侧滑手势、浏览器后退、iOS 边缘滑动）应该落在哪个动作上。
 *
 * - `leave`：放行，真正退出页面 —— **只有主菜单**
 * - `saveAndExit`：等同于该页面的「保存并返回主菜单」按钮
 * - `toMenu`：回到主菜单（规则页 / 取名页 / 退出提示页）
 */
export function resolveBackAction(screen: Screen): 'leave' | 'saveAndExit' | 'toMenu' {
  if (screen === 'menu') return 'leave';
  if (screen === 'game') return 'saveAndExit';
  return 'toMenu';
}
