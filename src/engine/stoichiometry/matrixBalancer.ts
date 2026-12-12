import { Rational, bigGcd, bigLcm } from './rational';

export interface MatrixSpeciesInput {
  formula: string;
  composition: Record<string, number>;
  charge: number;
}

export interface MatrixBalanceResult {
  balanced: boolean;
  nullspaceDim: number;
  reactantCoeffs: number[];
  productCoeffs: number[];
  elementRows: string[];
  speciesColumns: string[];
  initialMatrix: number[][];
  rrefMatrix: string[][];
  negativeReactantIndices: number[];
  negativeProductIndices: number[];
  reason?: string;
}

export function balanceStoichiometryMatrix(
  reactants: MatrixSpeciesInput[],
  products: MatrixSpeciesInput[]
): MatrixBalanceResult {
  const nR = reactants.length;
  const nP = products.length;
  const nCols = nR + nP;

  const elementSet = new Set<string>();
  let hasCharge = false;
  for (const sp of [...reactants, ...products]) {
    if (sp.charge !== 0) hasCharge = true;
    for (const [el, cnt] of Object.entries(sp.composition)) {
      if (cnt > 0) elementSet.add(el);
    }
  }

  const elements = Array.from(elementSet).sort();
  const elementRows = [...elements];
  if (hasCharge) elementRows.push('charge');

  const nRows = elementRows.length;
  const speciesColumns = [
    ...reactants.map((r) => `${r.formula} (反应物)`),
    ...products.map((p) => `${p.formula} (产物)`),
  ];

  // Build A: reactants positive, products negative so A * x = 0
  const initialMatrix: number[][] = Array.from({ length: nRows }, () => Array(nCols).fill(0));
  for (let r = 0; r < elements.length; r++) {
    const el = elements[r];
    for (let c = 0; c < nR; c++) {
      initialMatrix[r][c] = reactants[c].composition[el] ?? 0;
    }
    for (let c = 0; c < nP; c++) {
      initialMatrix[r][nR + c] = -(products[c].composition[el] ?? 0);
    }
  }
  if (hasCharge) {
    const rowIdx = elements.length;
    for (let c = 0; c < nR; c++) initialMatrix[rowIdx][c] = reactants[c].charge;
    for (let c = 0; c < nP; c++) initialMatrix[rowIdx][nR + c] = -products[c].charge;
  }

  // Convert to Rational matrix for exact Gaussian-Jordan elimination
  const mat: Rational[][] = initialMatrix.map((row) => row.map((v) => new Rational(v)));
  const pivotCols: number[] = [];
  let pivotRow = 0;

  for (let col = 0; col < nCols && pivotRow < nRows; col++) {
    // Find non-zero pivot in col from pivotRow downwards
    let sel = -1;
    for (let r = pivotRow; r < nRows; r++) {
      if (!mat[r][col].isZero()) {
        sel = r;
        break;
      }
    }
    if (sel === -1) continue;

    // Swap rows
    if (sel !== pivotRow) {
      const tmp = mat[pivotRow];
      mat[pivotRow] = mat[sel];
      mat[sel] = tmp;
    }

    // Scale pivot row to 1
    const pivotVal = mat[pivotRow][col];
    for (let c = col; c < nCols; c++) {
      mat[pivotRow][c] = mat[pivotRow][c].div(pivotVal);
    }

    // Eliminate all other rows (Jordan step)
    for (let r = 0; r < nRows; r++) {
      if (r === pivotRow || mat[r][col].isZero()) continue;
      const factor = mat[r][col];
      for (let c = col; c < nCols; c++) {
        mat[r][c] = mat[r][c].sub(factor.mul(mat[pivotRow][c]));
      }
    }

    pivotCols.push(col);
    pivotRow++;
  }

  const rrefMatrix = mat.map((row) => row.map((v) => v.toString()));
  const pivotSet = new Set(pivotCols);
  const freeCols: number[] = [];
  for (let c = 0; c < nCols; c++) {
    if (!pivotSet.has(c)) freeCols.push(c);
  }

  const nullspaceDim = freeCols.length;
  if (nullspaceDim === 0) {
    return {
      balanced: false,
      nullspaceDim,
      reactantCoeffs: Array(nR).fill(1),
      productCoeffs: Array(nP).fill(1),
      elementRows,
      speciesColumns,
      initialMatrix,
      rrefMatrix,
      negativeReactantIndices: [],
      negativeProductIndices: [],
      reason: '元素守恒方程仅有零解，反应物与产物原子种类或电荷无法守恒。',
    };
  }

  // Construct nullspace basis vectors
  const basisVectors: Rational[][] = freeCols.map((fCol) => {
    const vec: Rational[] = Array.from({ length: nCols }, () => Rational.ZERO);
    vec[fCol] = Rational.ONE;
    for (let r = 0; r < pivotCols.length; r++) {
      const pCol = pivotCols[r];
      vec[pCol] = mat[r][fCol].neg();
    }
    return vec;
  });

  // For 1D nullspace (standard chemical equations) or try summing basis if >1D
  let chosenVec = basisVectors[0];
  if (nullspaceDim > 1) {
    // Check if equal positive linear combination of basis vectors yields strictly positive vector
    const sumVec = Array.from({ length: nCols }, (_, idx) =>
      basisVectors.reduce((acc, b) => acc.add(b[idx]), Rational.ZERO)
    );
    if (sumVec.every((v) => v.num > 0n)) {
      chosenVec = sumVec;
    } else {
      return {
        balanced: false,
        nullspaceDim,
        reactantCoeffs: Array(nR).fill(1),
        productCoeffs: Array(nP).fill(1),
        elementRows,
        speciesColumns,
        initialMatrix,
        rrefMatrix,
        negativeReactantIndices: [],
        negativeProductIndices: [],
        reason: `守恒矩阵零空间维数为 ${nullspaceDim}（存在独立平行反应或自由变量），无法唯一确定化学计量比。`,
      };
    }
  }

  // Normalize sign so first reactant is positive
  if (chosenVec[0].num < 0n) {
    chosenVec = chosenVec.map((v) => v.neg());
  }

  // Scale by LCM of denominators to get integer vector
  let lcmDen = 1n;
  for (const v of chosenVec) {
    lcmDen = bigLcm(lcmDen, v.den);
  }
  let intVec = chosenVec.map((v) => Number((v.num * (lcmDen / v.den))));

  // Reduce by overall GCD
  let g = 0n;
  for (const x of intVec) g = bigGcd(g, BigInt(x));
  if (g > 1n) {
    intVec = intVec.map((x) => x / Number(g));
  }

  // Verify A * intVec === 0
  let conservationOk = true;
  for (let r = 0; r < nRows; r++) {
    let sum = 0;
    for (let c = 0; c < nCols; c++) {
      sum += initialMatrix[r][c] * intVec[c];
    }
    if (sum !== 0) {
      conservationOk = false;
      break;
    }
  }

  const reactantCoeffs = intVec.slice(0, nR);
  const productCoeffs = intVec.slice(nR);
  const negativeReactantIndices = reactantCoeffs
    .map((v, i) => (v <= 0 ? i : -1))
    .filter((i) => i >= 0);
  const negativeProductIndices = productCoeffs
    .map((v, i) => (v <= 0 ? i : -1))
    .filter((i) => i >= 0);

  const allPositive = negativeReactantIndices.length === 0 && negativeProductIndices.length === 0;

  return {
    balanced: conservationOk && allPositive,
    nullspaceDim,
    reactantCoeffs,
    productCoeffs,
    elementRows,
    speciesColumns,
    initialMatrix,
    rrefMatrix,
    negativeReactantIndices,
    negativeProductIndices,
    reason: allPositive ? undefined : '部分物质位于方程式错误一侧或计量数为零。',
  };
}
