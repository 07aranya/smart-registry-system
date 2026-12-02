"""Compare a nearest-neighbour classifier with exact normalized parcel matching."""
from difflib import SequenceMatcher
from math import dist
import re

# Synthetic examples: village, survey, second village, second survey, same parcel.
TRAIN = [
    ("Khed", "21/2", "Khed", "21-2", True),
    ("Manjari", "14/A", "Manjri", "14-A", True),
    ("Wagholi", "3/1", "Vagholi", "3-1", True),
    ("Alandi", "33", "Alandi", "32", False),
    ("Baner", "47/A", "Baner", "47/B", False),
    ("Karjat", "5", "Pune", "5", False),
]
TEST = [
    ("Hadapsar", "8/2", "Hadapsar", "8-2", True),
    ("Susgaon", "11/A", "Susgan", "11 A", True),
    ("Pirangut", "42", "Peerangut", "42", True),
    ("Talegaon", "9/2", "Talegaon", "9/3", False),
    ("Chakan", "52", "Paud", "52", False),
    ("Koregaon", "12/3", "Koregaon", "1/23", False),
]


def normalize(value):
    return tuple(re.findall(r"\d+|[^\W\d_]+", value.casefold()))


def features(pair):
    village, survey, other_village, other_survey, _ = pair
    similarity = SequenceMatcher(None, " ".join(normalize(village)), " ".join(normalize(other_village))).ratio()
    return similarity, int(normalize(survey) == normalize(other_survey))


def evaluate():
    training = [(features(pair), pair[-1]) for pair in TRAIN]
    results = []
    for pair in TEST:
        vector = features(pair)
        nearest = min(training, key=lambda sample: dist(sample[0], vector))
        exact = normalize(pair[0]) == normalize(pair[2]) and bool(vector[1])
        results.append((pair[-1], exact, nearest[1]))
        print(f"{pair[0]} {pair[1]} / {pair[2]} {pair[3]}: label={pair[-1]}, rule={exact}, model={nearest[1]}")
    for i, name in enumerate(("Normalized rule", "1-nearest neighbour"), start=1):
        correct = sum(row[i] == row[0] for row in results)
        false_flags = sum(row[i] and not row[0] for row in results)
        missed = sum(not row[i] and row[0] for row in results)
        print(f"{name}: {correct}/{len(TEST)} correct, {false_flags} false flags, {missed} missed")


if __name__ == "__main__":
    evaluate()
