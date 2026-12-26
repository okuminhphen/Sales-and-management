import { useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { Command, Moon, Search, Store, Sun } from "lucide-react";

import {
  getAdminNavigation,
  type AdminRole,
  type AdminTab,
} from "../AdminShell/adminNavigation";
import "./AdminCommandPalette.scss";

interface AdminCommandPaletteProps {
  activeTab: AdminTab;
  isOpen: boolean;
  onClose: () => void;
  onGoStorefront?: () => void;
  onSelectTab: (tab: AdminTab) => void;
  onToggleTheme: () => void;
  role: AdminRole;
  theme: "light" | "dark";
}

interface CommandItem {
  id: string;
  group: string;
  label: string;
  hint?: string;
  run: () => void;
}

const searchText = (value: string) =>
  value.trim().toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/đ/g, "d");

export const AdminCommandPalette = ({
  activeTab,
  isOpen,
  onClose,
  onGoStorefront,
  onSelectTab,
  onToggleTheme,
  role,
  theme,
}: AdminCommandPaletteProps) => {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const commands = useMemo<CommandItem[]>(() => {
    const navItems = getAdminNavigation(role).map((item) => ({
      id: `tab:${item.id}`,
      group: "Điều hướng nhanh",
      label: item.label,
      hint: activeTab === item.id ? "Đang mở" : "Chuyển tới",
      run: () => {
        onSelectTab(item.id);
        onClose();
      },
    }));

    const items: CommandItem[] = [
      ...navItems,
      {
        id: "action:theme",
        group: "Hệ thống",
        label: theme === "dark" ? "Chuyển sang giao diện sáng" : "Chuyển sang giao diện tối",
        hint: "Giao diện",
        run: () => {
          onToggleTheme();
          onClose();
        },
      },
    ];
    if (onGoStorefront) {
      items.push({
        id: "action:storefront",
        group: "Hệ thống",
        label: "Mở trang bán hàng",
        run: () => {
          onGoStorefront();
          onClose();
        },
      });
    }
    return items;
  }, [activeTab, onClose, onGoStorefront, onSelectTab, onToggleTheme, role, theme]);

  const filtered = useMemo(() => {
    const needle = searchText(query);
    if (!needle) return commands;
    return commands.filter(
      (item) =>
        searchText(item.label).includes(needle) ||
        searchText(item.group).includes(needle),
    );
  }, [commands, query]);

  const activeId = filtered[selectedIndex]?.id;

  useLayoutEffect(() => {
    if (!isOpen) return;
    const opener = document.activeElement;
    inputRef.current?.focus();
    return () => {
      if (opener instanceof HTMLElement) opener.focus();
    };
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeId) document.getElementById(activeId)?.scrollIntoView?.({ block: "nearest" });
  }, [activeId, isOpen]);

  useEffect(() => {
    if (!isOpen) {
      setQuery("");
      setSelectedIndex(0);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    // Only the combobox participates in the tab order. Options use virtual focus.
    if (event.key === "Tab") {
      event.preventDefault();
      event.stopPropagation();
      inputRef.current?.focus();
      return;
    }
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      onClose();
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setSelectedIndex((current) => (filtered.length ? (current + 1) % filtered.length : 0));
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      setSelectedIndex((current) =>
        filtered.length ? (current - 1 + filtered.length) % filtered.length : 0,
      );
      return;
    }
    if (event.key === "Enter" && filtered[selectedIndex]) {
      event.preventDefault();
      filtered[selectedIndex].run();
    }
  };

  return (
    <div
      className="hs-cmd-backdrop"
      onClick={(event) => {
        if (event.target === event.currentTarget) onClose();
      }}
      onKeyDown={handleKeyDown}
      role="presentation"
    >
      <div
        aria-label="Bảng lệnh nhanh quản trị"
        aria-modal="true"
        className="hs-cmd-dialog"
        role="dialog"
      >
        <div className="hs-cmd-search">
          <Search aria-hidden="true" size={16} />
          <input
            role="combobox"
            aria-expanded="true"
            aria-controls="admin-commands"
            aria-autocomplete="list"
            aria-activedescendant={activeId}
            aria-label="Tìm chức năng quản trị"
            onChange={(event) => { setQuery(event.target.value); setSelectedIndex(0); }}
            placeholder="Tìm trang hoặc lệnh…"
            ref={inputRef}
            type="search"
            value={query}
          />
          <kbd>ESC</kbd>
        </div>

        {filtered.length === 0 && <p className="hs-cmd-empty" role="status">Không tìm thấy lệnh phù hợp.</p>}
        <div className="hs-cmd-list" id="admin-commands" role="listbox" aria-label="Lệnh quản trị">
          {filtered.map((item, idx) => (
            <button
              aria-selected={idx === selectedIndex}
              className={`hs-cmd-item${idx === selectedIndex ? " is-active" : ""}`}
              id={item.id}
              key={item.id}
              tabIndex={-1}
              onMouseDown={(event) => event.preventDefault()}
              onClick={item.run}
              onMouseEnter={() => setSelectedIndex(idx)}
              role="option"
              type="button"
            >
              <span className="hs-cmd-item__icon">
                {item.id === "action:theme" ? (
                  theme === "dark" ? <Sun size={14} /> : <Moon size={14} />
                ) : item.id === "action:storefront" ? (
                  <Store size={14} />
                ) : (
                  <Command size={14} />
                )}
              </span>
              <span className="hs-cmd-item__label">{item.label}</span>
              {item.hint && <small>{item.hint}</small>}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};
