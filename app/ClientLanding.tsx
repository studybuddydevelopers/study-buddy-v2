"use client";

import { useEffect, useState } from "react";

import Button from "@/components/Button";
import Heading1 from "@/components/Heading1";
import Heading6 from "@/components/Heading6";
import Paragraph from "@/components/Paragraph";
import Image from "@/components/Image";
import Card from "@/components/Card";

export default function ClientLanding() {
  const [authLinkError, setAuthLinkError] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const url = new URL(window.location.href);
      const fragment = new URLSearchParams(url.hash.replace(/^#/, ""));
      const error = url.searchParams.get("error") ?? fragment.get("error");
      const errorCode =
        url.searchParams.get("error_code") ?? fragment.get("error_code");

      if (error || errorCode) {
        setAuthLinkError(true);
        window.history.replaceState(null, "", url.pathname);
      }
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  return (
    <>
      <div className="w-full max-w-7xl mx-auto px-6 py-10">

        {authLinkError && (
          <div
            className="mx-auto mt-4 max-w-3xl rounded-xl border border-red-200 bg-red-50 px-5 py-4 text-center text-sm text-red-800"
            role="alert"
          >
            This email link is invalid, expired, or has already been used. If
            you already confirmed it, log in. Otherwise, contact{" "}
            <a className="font-semibold underline" href="mailto:support@studybuddyng.com">
              support@studybuddyng.com
            </a>
            .
          </div>
        )}

        {/* HERO SECTION */}
        <section className="flex flex-col-reverse lg:flex-row-reverse items-center gap-12 mt-10">

          {/* Text Section */}
          <div className="w-full text-left lg:w-1/2">
            <Heading1>Ace your WAEC exams with Study Buddy</Heading1>

            <Paragraph size="lg">
              Practise WAEC-style questions, try a timed mock exam and ask your AI tutor
              to explain a tricky answer. Use your results to choose what to study next.
            </Paragraph>

            {/* Buttons */}
            <div className="mt-8 flex flex-col gap-4 min-[426px]:flex-row">
              <Button
                variant="primary"
                size="lg"
                href="/sign-up"
                className="w-full rounded-3xl min-[426px]:w-auto"
              >
                Get Started
              </Button>

              <Button
                variant="neutral"
                size="md"
                href="#features"
                className="w-full rounded-3xl pl-6 pr-6 min-[426px]:w-auto"
              >
                Learn More
              </Button>
            </div>
          </div>

          {/* Illustration */}
          <div className="flex w-full items-center justify-center rounded-3xl bg-primary-50 p-3 sm:p-6 lg:w-1/2">
            <Image
              src="/images/study-buddy-students.svg"
              alt="Two smiling Study Buddy students wearing purple and white shirts"
              width={1265}
              height={948}
              sizes="(min-width: 1024px) 50vw, 100vw"
              widths={[480, 768, 1265]}
              loading="eager"
              fetchPriority="high"
              rounded="xl"
              shadow="none"
              className="w-full object-contain"
            />
          </div>
        </section>

        {/* WHY CHOOSE SECTION */}
        <section id="features" tabIndex={-1} className="mt-28 rounded-xl">
          <Heading1 as="h2" align="center" gutter="md" className="mb-10">
            Why Choose Study Buddy?
          </Heading1>

          <div className="space-y-7">

            {/* Card 1 */}
            <Card className="w-full !max-w-none overflow-hidden" padding="none" shadow="sm" hover>
              <div className="flex flex-col md:min-h-72 md:flex-row">
                <div className="flex items-center justify-center bg-primary-50 p-4 sm:p-6 md:w-[46%]">
                  <Image
                    src="/images/study-plan.svg"
                    alt="Student selecting activities for a personalised study plan"
                    width={3000}
                    height={2250}
                    rounded="none"
                    className="!h-auto !w-full !object-contain"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-center px-6 py-8 sm:px-10 md:py-10">
                  <Heading6 as="h3" gutter="sm" weight="bold" className="text-left">
                    Plan your revision
                  </Heading6>

                  <Paragraph variant="superMuted" className="max-w-xl text-left">
                    Pick a subject and topic, then use your progress report to see
                    where a little more practice could help.
                  </Paragraph>
                </div>
              </div>
            </Card>

            {/* Card 2 */}
            <Card className="w-full !max-w-none overflow-hidden" padding="none" shadow="sm" hover>
              <div className="flex flex-col md:min-h-72 md:flex-row-reverse">
                <div className="flex items-center justify-center bg-primary-50 p-4 sm:p-6 md:w-[46%]">
                  <Image
                    src="/images/practice-tests.svg"
                    alt="Student completing a timed online practice test"
                    width={3000}
                    height={2250}
                    rounded="none"
                    className="!h-auto !w-full !object-contain"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-center px-6 py-8 sm:px-10 md:py-10">
                  <Heading6 as="h3" gutter="sm" weight="bold" className="text-left">
                    Practise under exam conditions
                  </Heading6>

                  <Paragraph variant="superMuted" className="max-w-xl text-left">
                    Try a timed mock exam, review your answers and revisit
                    the topics you found difficult.
                  </Paragraph>
                </div>
              </div>
            </Card>

            {/* Card 3 */}
            <Card className="w-full !max-w-none overflow-hidden" padding="none" shadow="sm" hover>
              <div className="flex flex-col md:min-h-72 md:flex-row">
                <div className="flex items-center justify-center bg-primary-50 p-4 sm:p-6 md:w-[46%]">
                  <Image
                    src="/images/expert-guidance.svg"
                    alt="Student following a guidance pathway towards success"
                    width={3000}
                    height={2250}
                    rounded="none"
                    className="!h-auto !w-full !object-contain"
                  />
                </div>

                <div className="flex flex-1 flex-col justify-center px-6 py-8 sm:px-10 md:py-10">
                  <Heading6 as="h3" gutter="sm" weight="bold" className="text-left">
                    Ask your AI tutor
                  </Heading6>

                  <Paragraph variant="superMuted" className="max-w-xl text-left">
                    Ask for a step-by-step explanation or another example.
                    Check important answers against your study materials.
                  </Paragraph>
                </div>
              </div>
            </Card>

          </div>
        </section>
      </div>
    </>
  );
}
