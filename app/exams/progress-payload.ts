type Answers = Readonly<Record<string, string>>;

// A null baseline means a manual save or an uncertain previous write. In both
// cases send the full snapshot, including any answers the learner cleared.
export function progressPayload(
  answers: readonly { id: string }[],
  current: Answers,
  saved: Answers | null
) {
  return answers.flatMap(({ id }) => {
    const userAnswer = current[id]?.trim() ?? "";
    if (saved && saved[id]?.trim() === userAnswer) return [];
    return [{ answerId: id, userAnswer }];
  });
}
