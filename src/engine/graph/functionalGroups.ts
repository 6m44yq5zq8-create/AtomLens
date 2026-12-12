import type { AtomNode, FunctionalGroupMatch, MolecularGraph } from './types';
import { getAdjacency } from './electronicStructure';

function findBenzeneRings(graph: MolecularGraph, adj: ReturnType<typeof getAdjacency>): string[][] {
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const carbons = graph.atoms.filter(
    (a) => a.element === 'C' && (a.isAromatic || (adj.get(a.id)?.some((e) => e.bond.order === 1.5) ?? false))
  );
  if (carbons.length < 6) return [];

  const rings: string[][] = [];
  const seenKey = new Set<string>();

  function dfs(start: string, curr: string, path: string[]) {
    if (path.length === 6) {
      const hasClosing = (adj.get(curr) ?? []).some(
        (n) => n.neighborId === start && (n.bond.isAromatic || n.bond.order === 1.5 || n.bond.order >= 1)
      );
      if (hasClosing) {
        const key = [...path].sort().join(',');
        if (!seenKey.has(key)) {
          seenKey.add(key);
          rings.push([...path]);
        }
      }
      return;
    }
    for (const { neighborId, bond } of adj.get(curr) ?? []) {
      const nbr = atomMap.get(neighborId);
      if (!nbr || nbr.element !== 'C') continue;
      if (!nbr.isAromatic && bond.order !== 1.5) continue;
      if (!path.includes(neighborId)) {
        path.push(neighborId);
        dfs(start, neighborId, path);
        path.pop();
      }
    }
  }

  for (const c of carbons) {
    dfs(c.id, c.id, [c.id]);
  }
  return rings;
}

export function detectFunctionalGroups(graph: MolecularGraph): FunctionalGroupMatch[] {
  const adj = getAdjacency(graph);
  const atomMap = new Map(graph.atoms.map((a) => [a.id, a]));
  const matches: FunctionalGroupMatch[] = [];

  const benzeneRings = findBenzeneRings(graph, adj);
  const aromaticCarbonIds = new Set<string>();
  for (const ring of benzeneRings) {
    ring.forEach((id) => aromaticCarbonIds.add(id));
    matches.push({
      type: 'benzene',
      nameZh: '苯环',
      atomIds: ring,
      keyAtomId: ring[0],
    });
  }

  const carboxylCarbonIds = new Set<string>();
  const esterCarbonIds = new Set<string>();
  const aldehydeCarbonIds = new Set<string>();
  const ketoneCarbonIds = new Set<string>();
  const carboxylateCarbonIds = new Set<string>();

  // 1. Detect Carbonyl-derived groups: Carboxyl, Carboxylate, Ester, Aldehyde, Ketone
  for (const atom of graph.atoms) {
    if (atom.element !== 'C') continue;
    const neighbors = adj.get(atom.id) ?? [];
    const carbonylO = neighbors.find(
      (n) => atomMap.get(n.neighborId)?.element === 'O' && n.bond.order === 2
    );
    const resonanceOs = neighbors.filter(
      (n) => atomMap.get(n.neighborId)?.element === 'O' && n.bond.order === 1.5
    );
    if (resonanceOs.length === 2) {
      carboxylateCarbonIds.add(atom.id);
      matches.push({
        type: 'carboxylate',
        nameZh: '羧酸根 (-COO-)',
        atomIds: [atom.id, ...resonanceOs.map((r) => r.neighborId)],
        keyAtomId: atom.id,
      });
      continue;
    }

    if (!carbonylO) continue;
    const singleOs = neighbors.filter(
      (n) =>
        atomMap.get(n.neighborId)?.element === 'O' &&
        n.bond.order === 1 &&
        n.neighborId !== carbonylO.neighborId
    );
    const hNeighbors = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'H');
    const cNeighbors = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'C');

    if (singleOs.length >= 1) {
      const oAtomId = singleOs[0].neighborId;
      const oNeighbors = adj.get(oAtomId) ?? [];
      const hasH = oNeighbors.some((n) => atomMap.get(n.neighborId)?.element === 'H');
      const otherC = oNeighbors.find((n) => n.neighborId !== atom.id && atomMap.get(n.neighborId)?.element === 'C');

      if (hasH) {
        carboxylCarbonIds.add(atom.id);
        const hId = oNeighbors.find((n) => atomMap.get(n.neighborId)?.element === 'H')!.neighborId;
        matches.push({
          type: 'carboxyl',
          nameZh: '羧基 (-COOH)',
          atomIds: [atom.id, carbonylO.neighborId, oAtomId, hId],
          keyAtomId: atom.id,
          reactiveSiteId: oAtomId,
        });
      } else if (otherC) {
        esterCarbonIds.add(atom.id);
        matches.push({
          type: 'ester',
          nameZh: '酯基 (-COO-)',
          atomIds: [atom.id, carbonylO.neighborId, oAtomId, otherC.neighborId],
          keyAtomId: atom.id,
          reactiveSiteId: oAtomId,
        });
      }
    } else if (hNeighbors.length >= 1) {
      aldehydeCarbonIds.add(atom.id);
      matches.push({
        type: 'aldehyde',
        nameZh: '醛基 (-CHO)',
        atomIds: [atom.id, carbonylO.neighborId, hNeighbors[0].neighborId],
        keyAtomId: atom.id,
        reactiveSiteId: hNeighbors[0].neighborId,
      });
    } else if (cNeighbors.length >= 2) {
      ketoneCarbonIds.add(atom.id);
      matches.push({
        type: 'ketone',
        nameZh: '酮羰基 (>C=O)',
        atomIds: [atom.id, carbonylO.neighborId],
        keyAtomId: atom.id,
      });
    }
  }

  // 2. Detect C=C and C#C
  const seenBonds = new Set<string>();
  for (const bond of graph.bonds) {
    if (seenBonds.has(bond.id)) continue;
    const a = atomMap.get(bond.from);
    const b = atomMap.get(bond.to);
    if (!a || !b) continue;
    if (a.element === 'C' && b.element === 'C') {
      if (bond.order === 2 && !bond.isAromatic) {
        seenBonds.add(bond.id);
        matches.push({
          type: 'alkene',
          nameZh: '碳碳双键 (C=C)',
          atomIds: [a.id, b.id],
          keyAtomId: a.id,
          reactiveSiteId: b.id,
        });
      } else if (bond.order === 3) {
        seenBonds.add(bond.id);
        matches.push({
          type: 'alkyne',
          nameZh: '碳碳三键 (C≡C)',
          atomIds: [a.id, b.id],
          keyAtomId: a.id,
          reactiveSiteId: b.id,
        });
      }
    }
  }

  // 3. Detect Alcohol, Phenol, Ether
  for (const atom of graph.atoms) {
    if (atom.element !== 'O') continue;
    const neighbors = adj.get(atom.id) ?? [];
    if (neighbors.length !== 2) continue;

    const hNbr = neighbors.find((n) => atomMap.get(n.neighborId)?.element === 'H');
    const cNbrs = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'C');

    if (hNbr && cNbrs.length === 1) {
      const cId = cNbrs[0].neighborId;
      if (carboxylCarbonIds.has(cId)) continue; // Already part of -COOH

      if (aromaticCarbonIds.has(cId)) {
        matches.push({
          type: 'phenol',
          nameZh: '酚羟基 (Ar-OH)',
          atomIds: [atom.id, hNbr.neighborId, cId],
          keyAtomId: atom.id,
          reactiveSiteId: cId,
        });
      } else {
        const cNeighbors = adj.get(cId) ?? [];
        const carbonCountOnAlpha = cNeighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'C').length;
        const alphaH = cNeighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'H').length;
        const degree = (carbonCountOnAlpha <= 1 ? 1 : carbonCountOnAlpha === 2 ? 2 : 3) as 1 | 2 | 3;

        const betaCarbons = cNeighbors
          .filter((n) => atomMap.get(n.neighborId)?.element === 'C')
          .map((n) => n.neighborId);
        let betaH = 0;
        for (const bcId of betaCarbons) {
          betaH += (adj.get(bcId) ?? []).filter((n) => atomMap.get(n.neighborId)?.element === 'H').length;
        }

        matches.push({
          type: 'alcohol',
          nameZh: `${degree === 1 ? '伯' : degree === 2 ? '仲' : '叔'}醇羟基 (-OH)`,
          atomIds: [atom.id, hNbr.neighborId, cId],
          keyAtomId: cId,
          reactiveSiteId: atom.id,
          degree,
          alphaHydrogens: alphaH,
          betaHydrogens: betaH,
          betaCarbonIds: betaCarbons,
        });
      }
    } else if (!hNbr && cNbrs.length === 2) {
      const c1 = cNbrs[0].neighborId;
      const c2 = cNbrs[1].neighborId;
      if (!esterCarbonIds.has(c1) && !esterCarbonIds.has(c2)) {
        matches.push({
          type: 'ether',
          nameZh: '醚键 (C-O-C)',
          atomIds: [c1, atom.id, c2],
          keyAtomId: atom.id,
        });
      }
    }
  }

  // 4. Detect Haloalkanes (-F, -Cl, -Br, -I)
  for (const atom of graph.atoms) {
    if (atom.element !== 'F' && atom.element !== 'Cl' && atom.element !== 'Br' && atom.element !== 'I') continue;
    const neighbors = adj.get(atom.id) ?? [];
    if (neighbors.length !== 1) continue;
    const cId = neighbors[0].neighborId;
    const cAtom = atomMap.get(cId);
    if (!cAtom || cAtom.element !== 'C') continue;

    const cNeighbors = adj.get(cId) ?? [];
    const carbonCountOnAlpha = cNeighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'C').length;
    const degree = (carbonCountOnAlpha <= 1 ? 1 : carbonCountOnAlpha === 2 ? 2 : 3) as 1 | 2 | 3;
    const betaCarbons = cNeighbors
      .filter((n) => atomMap.get(n.neighborId)?.element === 'C')
      .map((n) => n.neighborId);
    let betaH = 0;
    for (const bcId of betaCarbons) {
      betaH += (adj.get(bcId) ?? []).filter((n) => atomMap.get(n.neighborId)?.element === 'H').length;
    }

    matches.push({
      type: 'haloalkane',
      nameZh: `卤代烃基 (-${atom.element})`,
      atomIds: [atom.id, cId],
      keyAtomId: cId,
      reactiveSiteId: atom.id,
      degree,
      betaHydrogens: betaH,
      betaCarbonIds: betaCarbons,
    });
  }

  // 5. Detect Nitro (-NO2) & Amine (-NH2)
  for (const atom of graph.atoms) {
    if (atom.element !== 'N') continue;
    const neighbors = adj.get(atom.id) ?? [];
    const oNbrs = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'O');
    const cNbrs = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'C');
    const hNbrs = neighbors.filter((n) => atomMap.get(n.neighborId)?.element === 'H');

    if (oNbrs.length >= 2 && cNbrs.length >= 1) {
      matches.push({
        type: 'nitro',
        nameZh: '硝基 (-NO2)',
        atomIds: [atom.id, ...oNbrs.map((o) => o.neighborId)],
        keyAtomId: atom.id,
      });
    } else if (cNbrs.length >= 1 && hNbrs.length >= 1) {
      matches.push({
        type: 'amine',
        nameZh: '氨基 (-NH2)',
        atomIds: [atom.id, ...hNbrs.map((h) => h.neighborId)],
        keyAtomId: atom.id,
      });
    }
  }

  return matches;
}

export function countCarbonHydrogens(graph: MolecularGraph, carbonId: string): number {
  let count = 0;
  const atomMap = new Map<string, AtomNode>(graph.atoms.map((a) => [a.id, a]));
  for (const b of graph.bonds) {
    if (b.from === carbonId && atomMap.get(b.to)?.element === 'H') count += 1;
    else if (b.to === carbonId && atomMap.get(b.from)?.element === 'H') count += 1;
  }
  return count;
}
