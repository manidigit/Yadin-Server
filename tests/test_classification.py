import unittest
from scripts.classify_20_stages import classify_item


class StageTest(unittest.TestCase):
    def stage(self, text, phrase=False):
        item = dict(
            id="sample",
            contents=[dict(languageCode="es", text=text)],
            defaultDifficulty="MEDIUM" if phrase else "VERY_HARD",
            entryType="PHRASE" if phrase else "WORD",
            categoryId=1,
        )
        return classify_item(item, {1: "کار و شغل"}, {}, {}, {"plutonio": 20})

    def test_articles(self):
        for word in ["el / la alguacil", "El/La alguacil", "el alguacil / la alguacil", "el alguacil", "alguacil"]:
            self.assertEqual(self.stage(word), 18)
        for word in ["el", "él / ella", "un / una"]:
            self.assertEqual(self.stage(word), 1)
        self.assertEqual(self.stage("El/La paciente"), 3)
        self.assertEqual(self.stage("El paciente / la paciente"), 3)

    def test_ceiling(self):
        self.assertEqual(self.stage("añadir agua plutonio", True), 20)


if __name__ == "__main__":
    unittest.main()
