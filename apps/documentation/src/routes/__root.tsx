import {
  ActionIcon,
  AppShell,
  Box,
  Burger,
  Button,
  Group,
  NavLink,
  ScrollArea,
  Stack,
  TableOfContents,
  Text,
  Title,
  useMantineColorScheme,
} from "@mantine/core"
import { useDisclosure } from "@mantine/hooks"
import { spotlight } from "@mantine/spotlight"
import {
  IconBook2,
  IconBrackets,
  IconBrandGithub,
  IconComponents,
  IconDownload,
  IconFileImport,
  IconForms,
  IconKeyboard,
  IconMouse,
  IconMoon,
  IconSearch,
  IconSun,
  IconTerminal2,
} from "@tabler/icons-react"
import { createRootRoute, Link, Outlet, useNavigate, useRouter, useRouterState } from "@tanstack/react-router"
import type { JSX } from "react"
import { useEffect, useRef } from "react"
import { DocsSearch, DocsSearchButton } from "../components/DocsSearch"
import icon from "../../resources/icons/32x32.png"
import AppShellClasses from "../styles/AppShell.module.css"
import classes from "../styles/HeaderSearch.module.css"
import NavLinkClasses from "../styles/Navlink.module.css"
import TableOfContentsClasses from "../styles/TableOfContents.module.css"
import { Route as ViewerRoute } from "./viewer"
import { Route as EngineRoute } from "./engine"
import { Route as EngineShapesRoute } from "./engine/shapes"
import { Route as EngineSymbolsRoute } from "./engine/symbols"
import { Route as EngineIntegrationRoute } from "./engine/integration"
import { Route as EngineLibraryRoute } from "./engine/library"
import { Route as ViewerMouseRoute } from "./viewer/mouse"
import { Route as ViewerReadFileRoute } from "./viewer/read-file"
import { Route as ViewerShortcutsRoute } from "./viewer/shortcuts"
import { Route as ViewerInstallRoute } from "./viewer/install"
import { Route as SystemRequirementsRoute } from "./viewer/requirements"

export const Route = createRootRoute({
  component: App,
})

type PageConfig = {
  key: string
  to: () => string
  label: string
  description: string
  icon: JSX.Element
}

type HeaderLink = {
  to: () => string
  label: string
  pages: PageConfig[]
}

const headerLinks: HeaderLink[] = [
  {
    to: () => ViewerRoute.to,
    label: "Viewer",
    pages: [
      {
        key: "viewer-overview",
        to: () => ViewerRoute.to,
        label: "Overview",
        description: "",
        icon: <IconBook2 size={16} />,
      },
      {
        key: "viewer-requirements",
        to: () => SystemRequirementsRoute.to,
        label: "System Requirements",
        description: "Minimum system requirements for the viewer",
        icon: <IconBrandGithub size={16} />,
      },
      {
        key: "viewer-install",
        to: () => ViewerInstallRoute.to,
        label: "Installation",
        description: "How to install and use the viewer",
        icon: <IconDownload size={16} />,
      },
      {
        key: "viewer-read-file",
        to: () => ViewerReadFileRoute.to,
        label: "Reading Files",
        description: "Open artwork files in the viewer",
        icon: <IconFileImport size={16} />,
      },
      {
        key: "viewer-shortcuts",
        to: () => ViewerShortcutsRoute.to,
        label: "Keyboard Shortcuts",
        description: "Hotkeys for tools and display modes",
        icon: <IconKeyboard size={16} />,
      },
      {
        key: "viewer-mouse",
        to: () => ViewerMouseRoute.to,
        label: "Mouse and Gestures",
        description: "Pan, zoom, rotate, select and measure",
        icon: <IconMouse size={16} />,
      },
    ],
  },
  {
    to: () => EngineRoute.to,
    label: "Engine",
    pages: [
      {
        key: "developer-overview",
        to: () => EngineRoute.to,
        label: "Overview",
        description: "",
        icon: <IconBook2 size={16} />,
      },
      {
        key: "symbols",
        to: () => EngineSymbolsRoute.to,
        label: "Symbols",
        description: "Symbol Apertures",
        icon: <IconComponents size={16} />,
      },
      {
        key: "shapes",
        to: () => EngineShapesRoute.to,
        label: "Shapes",
        description: "Primitive and Composite shapes",
        icon: <IconForms size={16} />,
      },
      {
        key: "integration",
        to: () => EngineIntegrationRoute.to,
        label: "Integration",
        description: "Developer Implementation Guide",
        icon: <IconBrackets size={16} />,
      },
      {
        key: "library",
        to: () => EngineLibraryRoute.to,
        label: "Library Usage",
        description: "Commands for using GRX as a library",
        icon: <IconTerminal2 size={16} />,
      },
    ],
  },
]

console.log("headerLinks", headerLinks)

export default function App(): JSX.Element {
  const [opened, { toggle, close }] = useDisclosure(false)
  const { colorScheme, toggleColorScheme } = useMantineColorScheme()
  const navigate = useNavigate()
  const pathname = useRouterState({ select: (state) => state.location.pathname })
  const reinitializeRef = useRef<() => void>(() => {})
  const router = useRouter()

  useEffect(() => {
    const unsubscribe = router.subscribe("onRendered", () => {
      reinitializeRef.current()
    })
    return unsubscribe
  }, [router])

  const pageItems = headerLinks
    .filter((link) => opened || pathname.startsWith(link.to()))
    .map((link) => {
      const children = link.pages.map((page) => (
        <NavLink
          classNames={NavLinkClasses}
          variant="subtle"
          key={page.key}
          active={pathname === page.to()}
          label={page.label}
          description={page.description}
          leftSection={page.icon}
          onClick={() => {
            navigate({ to: page.to() })
            close()
          }}
        />
      ))
      return opened ? (
        <NavLink
          defaultOpened={true}
          classNames={NavLinkClasses}
          variant="subtle"
          key={link.to()}
          active={pathname.startsWith(link.to())}
          label={link.label}
          description=""
          leftSection={link.pages[0].icon}
        >
          {children}
        </NavLink>
      ) : (
        children
      )
    })

  const headerItems = headerLinks.map((link) => (
    <Button key={link.label} variant={pathname.includes(link.to()) ? "light" : "subtle"} onClick={() => navigate({ to: link.to() })}>
      {link.label}
    </Button>
  ))

  return (
    <>
      <DocsSearch />
      <AppShell
        padding="xl"
        layout="default"
        header={{ height: 80 }}
        navbar={{ width: 300, breakpoint: "md", collapsed: { mobile: !opened } }}
        aside={{ width: 280, breakpoint: "md", collapsed: { mobile: true, desktop: false } }}
        classNames={AppShellClasses}
      >
        <AppShell.Header>
          <Group h="100%" px="xl" justify="space-between" wrap="nowrap">
            <Group gap="md" wrap="nowrap" px="xl">
              <Burger opened={opened} onClick={toggle} hiddenFrom="md" size="sm" />
              <Link to="/" style={{ display: "inline-flex", alignItems: "center", gap: "0.5rem", color: "inherit", textDecoration: "none" }}>
                <img src={icon} alt="GRX Docs" />
                <Title order={2}>GRX Docs</Title>
              </Link>
              <Group ml={10} gap={5} className={classes.links} visibleFrom="sm">
                {headerItems}
              </Group>
            </Group>

            <Group gap="md" wrap="nowrap" px="xl">
              <DocsSearchButton />
              <ActionIcon variant="transparent" aria-label="Search documentation" onClick={spotlight.open} hiddenFrom="xs">
                <IconSearch size={18} />
              </ActionIcon>
              <ActionIcon
                variant="transparent"
                aria-label="Toggle color scheme"
                onClick={() => toggleColorScheme()}
                title={colorScheme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              >
                {colorScheme === "dark" ? <IconSun size={18} /> : <IconMoon size={18} />}
              </ActionIcon>
              <ActionIcon variant="transparent" aria-label="GitHub" component="a" href="https://github.com/hpcreery/GRX" target="_blank">
                <IconBrandGithub size={18} />
              </ActionIcon>
            </Group>
          </Group>
        </AppShell.Header>

        <AppShell.Navbar>
          <AppShell.Section>
            <Text fw={600} size="sm" px="sm" pt="sm" pb="sm" ta="center">
              {"Pages"}
            </Text>
          </AppShell.Section>

          <AppShell.Section component={ScrollArea} grow>
            <Stack gap={6}>{pageItems}</Stack>
          </AppShell.Section>
        </AppShell.Navbar>

        <AppShell.Aside visibleFrom="md">
          <AppShell.Section>
            <Text fw={600} size="sm" px="sm" pt="xs" pb="sm" ta="center">
              On this page
            </Text>
          </AppShell.Section>

          <AppShell.Section component={ScrollArea} grow>
            <Box id="toc-container">
              <TableOfContents
                reinitializeRef={reinitializeRef}
                variant="none"
                size="sm"
                radius="0"
                scrollSpyOptions={{
                  selector: "#page-content :is(h1, h2, h3)",
                }}
                getControlProps={({ data }) => ({
                  // onClick: () => data.getNode().scrollIntoView(),
                  component: "a",
                  href: `#${data.id}`,
                  children: data.value,
                })}
                classNames={TableOfContentsClasses}
              />
            </Box>
          </AppShell.Section>
        </AppShell.Aside>

        <AppShell.Main className="main">
          <Stack gap="lg" mx="auto" maw={1000}>
            <Outlet />
          </Stack>
        </AppShell.Main>
      </AppShell>
    </>
  )
}
