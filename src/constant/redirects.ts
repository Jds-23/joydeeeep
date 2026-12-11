export interface Redirect {
    id: string;
    link: string;
    loadingMessage: string;
    delay?: number; // Optional, defaults to 500ms
}

export const redirects: Redirect[] = [
    {
        id: "clubsss",
        link: "https://thoracic-cocoa-05d.notion.site/Create-A-Club-with-clubsss-03d277eb26d14180a66816f61d392c33",
        loadingMessage: "You're getting redirected to Notion Doc",
        delay: 500
    },
    {
        id: "github",
        link: "https://github.com/Jds-23",
        loadingMessage: "Taking you to GitHub profile...",
        delay: 800
    },
    {
        id: "rpc-plus-plus",
        link: "https://github.com/Jds-23/rpc-plus-plus",
        loadingMessage: "Taking you to GitHub repo...",
    },
    {
        id: "twitter",
        link: "https://x.com/0xJoydeeeep",
        loadingMessage: "Redirecting to Twitter...",
        // Uses default 500ms delay
    },
    {
        id: "multiverse-video",
        link: "https://youtu.be/kZ7jRes7904",
        loadingMessage: "Redirecting to YouTube...",
        // Uses default 500ms delay
    },
    {
        id: "net-demo-video",
        link: "https://www.youtube.com/watch?v=1PWm5ChG-XM",
        loadingMessage: "Redirecting to YouTube...",
        // Uses default 500ms delay
    },
    {
        id: "net-repo",
        link: "https://github.com/Jds-23/net-hook",
        loadingMessage: "Taking you to GitHub repo...",
        // Uses default 500ms delay
    },
    {
        id: "net-ui",
        link: "https://net-hook-demo.joydeepsingha68.workers.dev/",
        loadingMessage: "Taking you to UI...",
        // Uses default 500ms delay
    },
    {
        id: "colosseo",
        link: "https://colosseo.joydeeeep.com/?utm_source=twitter&utm_medium=social&utm_campaign=launch",
        loadingMessage: "Taking you to UI...",
        delay: 250
        // Uses default 500ms delay
    },
];
