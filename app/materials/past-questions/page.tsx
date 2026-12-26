import MaterialsUnavailable from "../MaterialsUnavailable";
import { createPageMetadata } from "@/lib/site-metadata";
import { getMaterialsOverview } from "../materials-data";
import PastQuestionsClient from "./PastQuestionsClient";

export const metadata = createPageMetadata({
  title: "Practice Questions",
  description:
    "Choose a subject, answer Study Buddy practice questions and use your results to identify the topics that need more revision.",
  index: false,
});

export default async function PastQuestionsPage() {
  const subjects = await getMaterialsOverview();
  if (subjects === null) return <MaterialsUnavailable retryPath="/materials/past-questions" />;
  return <PastQuestionsClient subjects={subjects} />;
}
