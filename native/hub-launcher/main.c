// StrongholdHub Windows entry point. Resolve everything relative to this executable.
#define _UNICODE
#include <windows.h>
#include <wchar.h>

static int fail(const wchar_t *message, BOOL test) {
    if (!test) MessageBoxW(NULL, message, L"卫戍终端", MB_OK | MB_ICONERROR);
    return 1;
}

int WINAPI wWinMain(HINSTANCE instance, HINSTANCE previous, PWSTR args, int show) {
    (void)instance;
    (void)previous;
    (void)show;
    BOOL test = wcscmp(args, L"--hub-check") == 0;
    wchar_t base[MAX_PATH], cwd[MAX_PATH], exe[MAX_PATH];
    DWORD len = GetModuleFileNameW(NULL, base, MAX_PATH);
    if (!len || len >= MAX_PATH) return fail(L"安装路径过长，请使用较短的目录。", test);
    wchar_t *end = wcsrchr(base, L'\\');
    if (!end) return fail(L"无法定位应用目录。", test);
    *end = 0;
    int n = swprintf(cwd, MAX_PATH, L"%ls\\StrongholdHub", base);
    if (n < 0 || n >= MAX_PATH) return fail(L"请将程序放在较短的路径中。", test);
    n = swprintf(exe, MAX_PATH, L"%ls\\node_modules\\electron\\dist\\electron.exe", cwd);
    if (n < 0 || n >= MAX_PATH || GetFileAttributesW(exe) == INVALID_FILE_ATTRIBUTES)
        return fail(L"未找到运行环境。请保留同级的 StrongholdHub 与 Stronghold 文件夹。", test);

    SetEnvironmentVariableW(L"ELECTRON_RUN_AS_NODE", NULL);
    SetEnvironmentVariableW(L"ELECTRON_NO_ATTACH_CONSOLE", NULL);
    wchar_t normal[] = L"electron.exe . --hub";
    wchar_t check[] = L"electron.exe . --hub --hub-check";
    STARTUPINFOW si = { .cb = sizeof(STARTUPINFOW) };
    PROCESS_INFORMATION pi = {0};
    if (!CreateProcessW(exe, test ? check : normal, NULL, NULL, FALSE, 0, NULL, cwd, &si, &pi))
        return fail(L"启动失败，请检查安装目录和 Windows 运行库。", test);
    CloseHandle(pi.hThread);
    DWORD status = 0;
    if (test) {
        WaitForSingleObject(pi.hProcess, INFINITE);
        if (!GetExitCodeProcess(pi.hProcess, &status)) status = 1;
    }
    CloseHandle(pi.hProcess);
    return (int)status;
}
