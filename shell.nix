{ pkgs ? import <nixpkgs> {} }:

pkgs.mkShell {
  name = "openwrt-user-management";

  packages = with pkgs; [
    bun
    nodejs_22
    postgresql
    openssl
    curl
    jq
    gh
    git
    shellcheck
  ];

  shellHook = ''
    export PATH="$PWD/node_modules/.bin:$PATH"
    echo "OpenWrt Access Manager dev shell ready (bun $(bun --version))"
    echo "Commands: bun install | bun run dev | bun run lint | bun test | bun run build"
  '';
}
