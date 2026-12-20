import json
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
METRICS_PATH = ROOT / "docs/V5_STEP4_SHADOW_METRICS.json"


class TestStep4ShadowTrial(unittest.TestCase):

    def test_shadow_metrics_artifact_exists_and_reconciles(self):
        self.assertTrue(METRICS_PATH.exists(), "Run scripts/run_v5_step4_shadow_trial.py first")
        data = json.loads(METRICS_PATH.read_text(encoding="utf-8"))
        self.assertEqual(data["schema"], "yadin.v5.step4.shadow_metrics")
        self.assertEqual(data["seedRevision"], 144)

        pc = data["promptComparison"]
        self.assertEqual(pc["legacyNormalPrompts"], 13457)
        self.assertEqual(pc["v5NormalPrompts"], 13457)
        self.assertEqual(pc["v5ReverseDeduplicatedFaPrompts"], 25037)
        self.assertEqual(pc["sharedFaPromptsWithMultiEs"], 2866)
        self.assertEqual(pc["maxEsEquivalentsPerFa"], 14)

        sf = data["storageFootprint"]
        self.assertEqual(sf["v5LazyUserCardStateRowsOnUntouchedSeed"], 0)
        self.assertEqual(sf["legacyPreseededLearningRows"], 26914)
        self.assertEqual(sf["legacyPreseededDifficultyRows"], 26914)

        mr = data["migrationAndRollback"]
        self.assertTrue(mr["midMigrationCrashRolledBackCleanly"])
        self.assertTrue(mr["idempotentExactMatch"])
        self.assertEqual(mr["reversedSymmetricRelationsFixed"], 43)
        self.assertEqual(mr["remainingReversedSymmetricRelations"], 0)
        self.assertEqual(mr["counts"]["translations"], 29183)
        self.assertEqual(mr["counts"]["legacyContentsRowsPreserved"], 42640)
        self.assertEqual(mr["counts"]["legacyLearningStateRowsPreserved"], 26914)
        self.assertEqual(mr["counts"]["legacyDifficultyStateRowsPreserved"], 26914)

        rec = data["reconciliationSimulation"]
        self.assertEqual(rec["oneToOneDeterministicDrift"], 0)
        self.assertEqual(rec["nToOneConservativeTrial"]["selectedStage"], "WEEKLY")
        self.assertEqual(rec["nToOneConservativeTrial"]["selectedNextReviewDay"], "2026-12-22")
        self.assertFalse(rec["nToOneConservativeTrial"]["blendedFsrsParameters"])
        self.assertEqual(rec["oneToNCompound"]["fabricatedSuccesses"], 0)
        self.assertEqual(rec["oneToNCompound"]["quotaDelta"], 0)
        ar = rec["attemptReconciliation"]
        self.assertEqual(ar["uniqueProcessed"], 2)
        self.assertEqual(ar["duplicateRetriesIgnored"], 1)
        self.assertEqual(ar["totalReviews"], 2)
        self.assertEqual(ar["totalCorrect"], 1)
        self.assertEqual(ar["lapses"], 1)
        self.assertEqual(ar["quotaUsed"], 2)
        self.assertEqual(ar["winningScheduleStage"], "WEEKLY")

        bench = data["queryLatencyBenchmarks"]
        for key in ("legacyForwardLookup", "v5ForwardLookup", "v5ReverseLookup", "v5CrossStageBlockLookup"):
            self.assertLess(bench[key]["p95Ms"], 5.0)


if __name__ == "__main__":
    unittest.main()
