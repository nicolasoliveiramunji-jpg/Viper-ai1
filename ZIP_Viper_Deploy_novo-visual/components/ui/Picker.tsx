"use client";
import { useEffect, useMemo, useRef, useState } from "react";

/**
 * Painel de escolha AURORA (substitui o <select> nativo, que o dono
 * achou feio no celular): botão + painel próprio com busca ao digitar
 * (sem acento), grupos, check no selecionado, teclado e toque.
 */
export type PickerOption = { value: string; label: string; hint?: string; group?: string };

const norm = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().trim();

export default function Picker({
  value, onChange, options, placeholder = "Escolha", searchPlaceholder = "Buscar…",
  searchable = true, ariaLabel, footer, allowCustom = false, maxRender = 250,
}: {
  value: string;
  onChange: (v: string) => void;
  options: PickerOption[];
  placeholder?: string;
  searchPlaceholder?: string;
  searchable?: boolean;
  ariaLabel?: string;
  footer?: string;
  /** Oferece "Usar texto digitado" quando a busca não é uma opção exata. */
  allowCustom?: boolean;
  /** Teto de itens renderizados (listas mundiais têm dezenas de milhares). */
  maxRender?: number;
}) {
  const [open, setOpen] = useState(false);
  const [flipUp, setFlipUp] = useState(false);
  const [query, setQuery] = useState("");
  const [highlight, setHighlight] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const selected = options.find(o => o.value === value);
  const normalized = useMemo(
    () => options.map(o => ({ o, hay: `${norm(o.label)} ${norm(o.hint ?? "")}` })),
    [options],
  );
  const filtered = useMemo(() => {
    const q = norm(query);
    const base = !q ? options : normalized.filter(x => x.hay.includes(q)).map(x => x.o);
    const typed = query.trim();
    if (allowCustom && typed && !base.some(o => norm(o.label) === q || o.value === typed)) {
      return [{ value: typed, label: `Usar “${typed}”`, hint: "texto digitado", group: "Não achou na lista?" }, ...base];
    }
    return base;
  }, [options, normalized, query, allowCustom]);
  const visible = filtered.slice(0, maxRender);

  useEffect(() => {
    if (!open) return;
    // Perto do fim da tela o painel abre para CIMA (senão corta).
    try {
      const rect = rootRef.current?.getBoundingClientRect();
      if (rect) {
        const below = window.innerHeight - rect.bottom;
        setFlipUp(below < 380 && rect.top > below);
      }
    } catch { setFlipUp(false); }
    setQuery("");
    setHighlight(Math.max(0, options.findIndex(o => o.value === value)));
    const t = setTimeout(() => inputRef.current?.focus(), 30);
    const onDoc = (e: MouseEvent | TouchEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", onDoc);
    document.addEventListener("touchstart", onDoc);
    document.addEventListener("keydown", onKey);
    return () => {
      clearTimeout(t);
      document.removeEventListener("mousedown", onDoc);
      document.removeEventListener("touchstart", onDoc);
      document.removeEventListener("keydown", onKey);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  useEffect(() => { setHighlight(0); }, [query]);
  useEffect(() => {
    listRef.current?.querySelector(`[data-idx="${highlight}"]`)?.scrollIntoView({ block: "nearest" });
  }, [highlight]);

  function choose(o: PickerOption) { onChange(o.value); setOpen(false); }

  function onInputKey(e: React.KeyboardEvent) {
    if (e.key === "ArrowDown") { e.preventDefault(); setHighlight(h => Math.min(h + 1, filtered.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setHighlight(h => Math.max(h - 1, 0)); }
    else if (e.key === "Enter") { e.preventDefault(); const o = visible[highlight]; if (o) choose(o); }
  }

  let lastGroup: string | undefined;
  return (
    <div ref={rootRef} className="aurora-picker">
      <button
        type="button"
        className="aurora-picker-btn"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-label={ariaLabel}
        onClick={() => setOpen(v => !v)}
      >
        <span className={selected ? "aurora-picker-value" : "aurora-picker-placeholder"}>
          {selected ? selected.label : placeholder}
        </span>
        <span className={`aurora-picker-chevron${open ? " open" : ""}`} aria-hidden="true">▾</span>
      </button>
      {open && (
        <div className={`aurora-picker-panel${flipUp ? " flip-up" : ""}`} role="listbox" aria-label={ariaLabel}>
          {searchable && (
            <div className="aurora-picker-search">
              <span aria-hidden="true">⌕</span>
              <input
                ref={inputRef}
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
                onKeyDown={onInputKey}
                placeholder={searchPlaceholder}
                aria-label={searchPlaceholder}
                autoComplete="off"
              />
              {query && (
                <button type="button" aria-label="Limpar busca" onClick={() => setQuery("")}>✕</button>
              )}
            </div>
          )}
          <div ref={listRef} className="aurora-picker-list">
            {filtered.length === 0 && (
              <p className="aurora-picker-empty">Nada encontrado para “{query}”. Tente outro nome.</p>
            )}
            {visible.map((o, i) => {
              const showGroup = o.group && o.group !== lastGroup;
              lastGroup = o.group;
              const isSel = o.value === value;
              return (
                <div key={`${o.group ?? ""}|${o.value}|${o.label}`}>
                  {showGroup && <p className="aurora-picker-group">{o.group}</p>}
                  <button
                    type="button"
                    role="option"
                    aria-selected={isSel}
                    data-idx={i}
                    className={`aurora-picker-item${isSel ? " selected" : ""}${i === highlight ? " highlight" : ""}`}
                    onMouseEnter={() => setHighlight(i)}
                    onClick={() => choose(o)}
                  >
                    <span className="aurora-picker-item-label">
                      {o.label}
                      {o.hint && <small>{o.hint}</small>}
                    </span>
                    {isSel && <span className="aurora-picker-check" aria-hidden="true">✓</span>}
                  </button>
                </div>
              );
            })}
          </div>
          {filtered.length > visible.length && (
            <p className="aurora-picker-footer">
              Mostrando {visible.length} de {filtered.length} — digite para filtrar e achar mais rápido.
            </p>
          )}
          {footer && <p className="aurora-picker-footer">{footer}</p>}
        </div>
      )}
    </div>
  );
}
