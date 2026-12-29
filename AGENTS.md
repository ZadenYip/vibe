
## Frontend design system

- Use Ant Design for React for frontend UI work. Refer to https://ant.design/components/overview-cn/ and the installed antd version.
- Prefer Ant Design components and icons. Configure the Chinese locale and shared theme through ConfigProvider. Follow DESIGN.md for project layout and use Ant Design tokens for styling.
- Before finishing frontend work, check desktop layouts first, then narrow widths. Verify controls, keyboard interaction and loading, empty and error states.
- Keep all UI text at least 12px at every breakpoint, including table headers, captions, dates, badges and helper text. Check typography tokens and component overrides.
- Use multiples of 4px or 6px for margins, padding, gaps and gutters at every breakpoint. Prefer Ant Design spacing tokens.
- Leave visible space between adjacent components and between page content, navigation and viewport edges. Check desktop and mobile layouts for touching components.
