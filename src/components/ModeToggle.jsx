// 用户菜单里的「外观」子菜单:明暗(浅色 / 深色 / 跟随系统,原顶栏太阳/月亮按钮,
// 2026-10-12 移入用户菜单)+ 配色(默认黑白 / 纸面)。两者正交,
// 只存本浏览器 localStorage,不是服务端设置。
import { Contrast, Monitor, Moon, Newspaper, Palette, Sun } from "lucide-react"
import {
  DropdownMenuLabel,
  DropdownMenuRadioGroup,
  DropdownMenuRadioItem,
  DropdownMenuSeparator,
  DropdownMenuSub,
  DropdownMenuSubContent,
  DropdownMenuSubTrigger,
} from "@/components/ui/dropdown-menu"
import { useTheme } from "@/components/theme-provider.jsx"

export function ThemeSubMenu() {
  const { theme, setTheme, palette, setPalette } = useTheme()
  return (
    <DropdownMenuSub>
      <DropdownMenuSubTrigger>
        <Palette />
        外观
      </DropdownMenuSubTrigger>
      <DropdownMenuSubContent>
        <DropdownMenuLabel>明暗</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={theme} onValueChange={setTheme}>
          <DropdownMenuRadioItem value="light">
            <Sun />
            浅色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="dark">
            <Moon />
            深色
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="system">
            <Monitor />
            跟随系统
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
        <DropdownMenuSeparator />
        <DropdownMenuLabel>配色</DropdownMenuLabel>
        <DropdownMenuRadioGroup value={palette} onValueChange={setPalette}>
          <DropdownMenuRadioItem value="neutral">
            <Contrast />
            默认黑白
          </DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="paper">
            <Newspaper />
            纸面
          </DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuSubContent>
    </DropdownMenuSub>
  )
}
