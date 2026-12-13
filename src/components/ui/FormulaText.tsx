import React from 'react';

interface FormulaTextProps {
  formula: string;
  className?: string;
}

/**
 * Formats chemical formulas with proper subscripts & ionic superscripts without raw HTML injection.
 * Handles H2O, SO4^2-, Fe3+, NH4+, MnO4-, Al(OH)4-, CH3COOH, [Cu(NH3)4]2+, C2H5OH, etc.
 */
export const FormulaText: React.FC<FormulaTextProps> = ({ formula, className = '' }) => {
  const tokens: React.ReactNode[] = [];
  let s = formula.trim();

  // Extract trailing charge consistently with extractChargeAndCore
  let chargeStr = '';
  const bracketM = s.match(/^(\[.+\])\^?(\d*[+-])$/);
  if (bracketM) {
    s = bracketM[1];
    chargeStr = bracketM[2];
  } else {
    const caretM = s.match(/^(.+?)\^(\d*[+-])$/);
    if (caretM) {
      s = caretM[1];
      chargeStr = caretM[2];
    } else {
      const monoM = s.match(/^([A-Z][a-z]?)(\d*[+-])$/);
      if (monoM) {
        s = monoM[1];
        chargeStr = monoM[2];
      } else {
        const polyM = s.match(/^(.+?)([+-])$/);
        if (polyM && !/[+-]$/.test(polyM[1])) {
          s = polyM[1];
          chargeStr = polyM[2];
        }
      }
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

/**
 * Renders an equation string (such as ionic equation) with proper chemical subscripts/superscripts per token.
 */
export const EquationText: React.FC<{ text: string; className?: string }> = ({ text, className = '' }) => {
  const parts = text.split(/(\s+|\s=\s|\s⇌\s|\s\+\s)/);
  return (
    <span className={`tabular ${className}`.trim()}>
      {parts.map((part, idx) => {
        if (!part || /^\s+$/.test(part) || part === '+' || part === '=' || part === '⇌') {
          return <React.Fragment key={idx}>{part}</React.Fragment>;
        }
        // Handle leading stoichiometric coefficient and trailing gas/precipitate arrows
        const m = part.match(/^(\d*)([A-Za-z\[].*?)(↑|↓)?$/);
        if (!m) return <React.Fragment key={idx}>{part}</React.Fragment>;
        const [, coeff, coreFormula, arrow] = m;
        return (
          <React.Fragment key={idx}>
            {coeff ? <span>{coeff}</span> : null}
            <FormulaText formula={coreFormula} />
            {arrow ?? ''}
          </React.Fragment>
        );
      })}
    </span>
  );
};
