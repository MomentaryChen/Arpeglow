export default {
  title: '鋼琴卷簾',
  seekHint: '點卷簾可以跳到該位置',
  editHint: '點一個音來改',
  selected: (note: string) => `已選 ${note}`,
  remove: '刪除',
  /** 一次還原所有的修改 */
  undo: '還原',
  zoomOut: '縮小',
  zoomIn: '放大',
};
