import { ReactNode } from "react";
import { Header } from "./header";

interface AppLayoutProps {
  children: ReactNode;
  title: string;
  subtitle?: string;
  headerChildren?: ReactNode;
  searchBar?: React.ReactNode;
  brand?: boolean;
}

/**
 * Page-level layout: hairline header + content surface.
 * Surface = bg-base. Outer padding lives here so pages can be narrative-flat.
 */
export function AppLayout({
  children,
  title,
  subtitle,
  headerChildren,
  searchBar,
  brand,
}: AppLayoutProps) {
  return (
    <>
      <Header title={title} subtitle={subtitle} searchBar={searchBar} brand={brand}>
        {headerChildren}
      </Header>

      <main className="flex-1 bg-surface-base">
        <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-8 sm:py-10">
          {children}
        </div>
      </main>
    </>
  );
}
