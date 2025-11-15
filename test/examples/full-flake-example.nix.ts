// TypeScript file with export default
export default {
    description: "A very basic flake",

    inputs: {
        haskellNix: {
            url:  "github:input-output-hk/haskell.nix"
        },
        nixpkgs: {
            follows: "haskellNix/nixpkgs-unstable"
        } ,
        flakeUtils: {
            url:  "github:numtide/flake-utils"
        }
    },

    outputs: ({haskellNix, nixpkgs, flakeUtils}) =>
        ({ someValue: "yess please!"}),


    nixConfig : {
        "extra-substituters": [
            "https://cache.iog.io",
            "https://cache.zw3rk.com"
        ],
        "extra-trusted-public-keys" : [
            "hydra.iohk.io:f/Ea+s+dFdN+3Y/G+FDgSq+a5NEWhJGzdjvKNGv0/EQ=",
            "loony-tools:pr9m4BkM/5/eSTZlkQyRt57Jz7OMBxNSUiMC4FkcNfk="
        ],
        "allow-import-from-derivation": true
    }
}
