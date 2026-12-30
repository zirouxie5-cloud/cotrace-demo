"use client";

import React from "react";
import { Keyboard, X } from "lucide-react";

interface ShortcutModalProps {
  onClose: () => void;
}

const GROUPS = [
  {
    title: "Figma 标准画布操控",
    items: [
      { keys: "V", desc: "选择与框选工具（空白处左键拖拽框选多张卡片）" },
      { keys: "H / 按住 Space", desc: "抓手平移画布（也支持鼠标中键拖拽 / 双指滑动）" },
      { keys: "Ctrl + 滚轮", desc: "以当前鼠标指针为中心平滑缩放画布" },
      { keys: "Shift + 1", desc: "适配全部画布内容自动居中" },
      { keys: "Ctrl + 0", desc: "缩放重置为 100%" },
      { keys: "方向键 / Shift+方向键", desc: "微调选中卡片位置（4px / 16px）" },
      { keys: "Delete / Backspace", desc: "移除选中画布卡片（下游引用受安全保护）" },
      { keys: "Ctrl+Z / Ctrl+Shift+Z", desc: "撤销 / 重做画布移动、分组拖动与卡片删除" },
    ],
  },
  {
    title: "Figma 原位气泡评论",
    items: [
      { keys: "C", desc: "进入评论模式：点击任意包装图局部、卡片或画布原地评论" },
      { keys: "Shift + C", desc: "一键显示 / 隐藏画布上全部水滴评论图钉" },
      { keys: "Ctrl + Enter", desc: "在原位评论气泡输入框中快速发布评论" },
      { keys: "Esc", desc: "取消当前评论草稿 / 退出评论模式 / 取消选择" },
    ],
  },
  {
    title: "就地填示例与步骤提示",
    items: [
      { keys: "Alt + F", desc: "向当前打开的输入框/弹窗一键填入示例内容（不自动提交）" },
      { keys: "Alt + → / Alt + ←", desc: "切换下一步 / 上一步文字引导提示" },
      { keys: "Alt + 1 ~ Alt + 8", desc: "直接查看第 1–8 步操作提示" },
      { keys: "Alt + G", desc: "收起 / 展开顶部步骤提示小胶囊" },
      { keys: "?", desc: "随时打开 / 关闭本快捷键速查面板" },
    ],
  },
];

export function ShortcutModal({ onClose }: ShortcutModalProps) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="max-h-[85vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-[#DFDBD2] bg-[#FFFEFA] p-5 shadow-2xl"
      >
        <div className="mb-4 flex items-center justify-between border-b border-[#EFECE4] pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-[#285C50]" />
            <h3 className="text-sm font-bold text-[#25302C]">平台快捷键速查表</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[#6B706C] hover:bg-[#F3F1EC]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="space-y-4">
          {GROUPS.map((g) => (
            <div key={g.title}>
              <div className="mb-2 text-xs font-bold text-[#285C50]">{g.title}</div>
              <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
                {g.items.map((it) => (
                  <div
                    key={it.keys}
                    className="flex items-center justify-between gap-2 rounded-lg border border-[#ECE8DF] bg-[#FAF9F6] px-2.5 py-1.5 text-[11px]"
                  >
                    <span className="text-[#3C423F]">{it.desc}</span>
                    <kbd className="shrink-0 rounded border border-[#D4CFC4] bg-white px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[#25302C]">
                      {it.keys}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
