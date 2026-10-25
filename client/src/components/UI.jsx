import React from "react";
import { C } from "../constants.js";

export function Avatar({ user, size = 36 }) {
  if (!user) return null;

  const initials = user.init || user.short?.slice(0, 2).toUpperCase() || "??";

  return (
    <div
      className="flex items-center justify-center rounded-full font-bold text-white"
      style={{
        width: size,
        height: size,
        background: user.color || C.slate,
        fontSize: size * 0.4,
      }}
      title={user.name}>
      {initials}
    </div>
  );
}

export function Badge({ children, color, small }) {
  return (
    <span
      className={`inline-flex items-center rounded-full font-semibold ${small ? "px-2 py-0.5 text-xs" : "px-2.5 py-1 text-sm"}`}
      style={{ background: color + "1A", color }}>
      {children}
    </span>
  );
}

export function Card({ children, className = "", style = {} }) {
  return (
    <div
      className={`rounded-2xl p-6 ${className}`}
      style={{ background: C.card, border: `1px solid ${C.line}`, ...style }}>
      {children}
    </div>
  );
}

export function Button({ children, onClick, variant = "primary", disabled, icon, small, className = "" }) {
  const styles = {
    primary: {
      background: `linear-gradient(135deg, ${C.ember}, ${C.flame})`,
      color: "#fff",
    },
    secondary: {
      background: C.card,
      color: C.text,
      border: `1px solid ${C.line}`,
    },
    ghost: {
      background: "transparent",
      color: C.mute,
    },
  };

  return (
    <button
      onClick={onClick}
      disabled={disabled}
      className={`flex items-center justify-center gap-2 rounded-xl font-bold transition-opacity disabled:opacity-50 ${
        small ? "px-3 py-1.5 text-sm" : "px-4 py-2.5 text-sm"
      } ${className}`}
      style={styles[variant]}>
      {icon}
      {children}
    </button>
  );
}

export function Modal({ children, onClose, title, wide }) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center"
      style={{ background: "rgba(22, 27, 38, 0.8)" }}
      onClick={onClose}>
      <div
        className={`rounded-2xl p-6 shadow-2xl ${wide ? "max-w-4xl" : "max-w-lg"} w-full`}
        style={{ background: C.card }}
        onClick={(e) => e.stopPropagation()}>
        {title && (
          <div className="mb-4 text-xl font-bold" style={{ color: C.text }}>
            {title}
          </div>
        )}
        {children}
      </div>
    </div>
  );
}

export function Input({ value, onChange, placeholder, type = "text", disabled }) {
  return (
    <input
      type={type}
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      disabled={disabled}
      className="w-full rounded-lg px-3 py-2 text-sm outline-none transition-colors"
      style={{
        background: C.paper,
        border: `1px solid ${C.line}`,
        color: C.text,
      }}
    />
  );
}

export function Select({ value, onChange, options, placeholder }) {
  return (
    <select
      value={value}
      onChange={(e) => onChange(e.target.value)}
      className="w-full rounded-lg px-3 py-2 text-sm outline-none"
      style={{
        background: C.paper,
        border: `1px solid ${C.line}`,
        color: C.text,
      }}>
      {placeholder && <option value="">{placeholder}</option>}
      {options.map((opt) => (
        <option key={opt.value} value={opt.value}>
          {opt.label}
        </option>
      ))}
    </select>
  );
}
