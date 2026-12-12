import React from 'react';

interface FormulaTextProps {
  formula: string;
  className?: string;
}

/**
 * Formats chemical formulas with proper subscripts & ionic superscripts without raw HTML injection.
 * Handles e.g. H2O, SO4^2-, Fe3+, CH3COOH, [Cu(NH3)4]2+, C2H5OH.
 */
export const FormulaText: React.FC<FormulaTextProps> = ({ formula, className = '' }) => {
  const tokens: React.ReactNode[] = [];
  let s = formula.trim();

  // Extract trailing charge (e.g. ^2-, 2+, +, -)
  let chargeStr = '';
  const caretM = s.match(/^(.+?)\^(\d*[+-])$/);
  if (caretM) {
    s = caretM[1];
    chargeStr = caretM[2];
  } else {
    const tailM = s.match(/^(.+?)(\d*[+-])$/);
    if (tailM && !/[+-]$/.test(tailM[1])) {
      s = tailM[1];
      chargeStr = tailM[2];
    }
  }

  // Parse base formula digits into subscripts (skip leading stoichiometric coeff if present)
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/\d/.test(ch) && i > 0 && /[A-Za-z)\]]/.test(s[i - 1])) {
      let num = ch;
      i++;
      while (i < s.length && /\d/.test(s[i])) num += s[i++];
      tokens.push(<sub key={`sub_${i}`}>{num}</sub>);
    } else if (ch === '#') {
      tokens.push(<span key={`tr_${i}`}>≡</span>);
      i++;
    } else {
      tokens.push(<span key={`ch_${i}`}>{ch}</span>);
      i++;
    }
  }

  if (chargeStr) {
    tokens.push(<sup key="charge">{chargeStr}</sup>);
  }

  return <span className={`tabular ${className}`.trim()}>{tokens}</span>;
};
