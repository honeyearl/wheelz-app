// Shared pieces for the Operator Portal tabs, so they all look the same.
import React from 'react';

export const inputCls = 'w-full px-3 py-2 rounded-xl border border-[#D9D9DB] focus:border-[#FEC008] focus:outline-none text-sm bg-white disabled:bg-[#F6F6F6]';
export const primaryBtn = 'px-4 py-2 rounded-full bg-[#FEC008] text-[#3D3D40] text-xs font-semibold cursor-pointer disabled:opacity-50';
export const plainBtn = 'px-4 py-2 rounded-full border border-[#D9D9DB] bg-white text-xs font-semibold cursor-pointer disabled:opacity-50 hover:border-[#3D3D40]';
export const card = 'bg-white p-5 rounded-2xl border border-[#ECECEC]';

export const Field = ({ label, className = '', children }) => (
  <label className={`block text-xs font-semibold space-y-1 ${className}`}>
    <span>{label}</span>
    {children}
  </label>
);

export const Empty = ({ children }) => (
  <div className="bg-white p-6 rounded-2xl border border-dashed border-[#D9D9DB] text-center text-sm text-[#636368]">{children}</div>
);

export const Chip = ({ tone = 'muted', children }) => {
  const tones = { ok: 'bg-[#F3F8E6] text-[#4D6A10]', due: 'bg-[#FFF6D6] text-[#7A5A00]', bad: 'bg-[#FDEDEB] text-[#D9251C]', muted: 'bg-[#F2F2F2] text-[#636368]' };
  return <span className={`inline-block text-[11px] font-medium px-2.5 py-0.5 rounded-full whitespace-nowrap ${tones[tone]}`}>{children}</span>;
};
