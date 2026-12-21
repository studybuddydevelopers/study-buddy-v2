"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import Image from "@/components/Image";
import StudyBuddyIcon, {
  type StudyBuddyIconName,
} from "@/components/StudyBuddyIcon";

const ACTIVE_COLOR = "#6C3483";
const INACTIVE_COLOR = "#6B7280";

interface NavTab {
  label: string;
  href: string;
  iconName?: StudyBuddyIconName;
  imageSrc?: string;
}

const TABS: NavTab[] = [
  { label: "Home", href: "/dashboard", iconName: "dashboard" },
  { label: "Materials", href: "/materials", iconName: "materials" },
  { label: "Exams", href: "/exams", iconName: "exams" },
  { label: "Progress", href: "/progress", iconName: "progress" },
  { label: "Chat", href: "/chat", iconName: "chat" },
  {
    label: "Profile",
    href: "/profile",
    imageSrc: "/images/profile-avatar.svg",
  },
];

export default function BottomNav() {
  const pathname = usePathname();
  const activeIndex = TABS.findIndex(({ href }) => pathname === href || pathname.startsWith(href + "/"));

  return (
    <nav
      aria-label="Primary mobile navigation"
      className="fixed bottom-0 left-0 right-0 z-50 grid bg-white border-t border-gray-100"
      style={{
        gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))`,
        height: "calc(64px + env(safe-area-inset-bottom))",
        paddingBottom: "env(safe-area-inset-bottom)",
      }}
    >
      {activeIndex >= 0 && (
        <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-0 overflow-hidden">
          <span
            className="flex justify-center transition-none motion-safe:transition-transform motion-safe:duration-200 motion-safe:ease-out"
            style={{ transform: `translateX(${((activeIndex + 0.5) / TABS.length - 0.5) * 100}%)` }}
          >
            <span className="h-1 w-9 rounded-b-full bg-primary-500" />
          </span>
        </span>
      )}
      {TABS.map(({ label, href, iconName, imageSrc }, index) => {
        const isActive = index === activeIndex;
        const color = isActive ? ACTIVE_COLOR : INACTIVE_COLOR;

        return (
          <Link
            key={href}
            href={href}
            prefetch={false}
            aria-current={isActive ? "page" : undefined}
            className="flex min-h-11 min-w-0 flex-col items-center justify-center gap-1 rounded-lg focus-visible:!outline-offset-[-3px]"
          >
            {imageSrc ? (
              <span
                className={`overflow-hidden rounded-full transition ${
                  isActive
                    ? "ring-2 ring-primary-500 ring-offset-1"
                    : "opacity-60"
                }`}
              >
                <Image
                  src={imageSrc}
                  alt=""
                  width={24}
                  height={24}
                  sizes="24px"
                  widths={[24, 48]}
                  rounded="full"
                  className="!h-6 !w-6 object-cover"
                />
              </span>
            ) : iconName ? (
              <StudyBuddyIcon
                name={iconName}
                size={26}
                className={isActive ? "" : "opacity-55 grayscale-[35%]"}
              />
            ) : null}
            <span className="text-xs leading-none tracking-tight" style={{ color }}>
              {label}
            </span>
          </Link>
        );
      })}
    </nav>
  );
}
