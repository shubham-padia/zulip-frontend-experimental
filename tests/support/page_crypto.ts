// Gives jsdom's pages the part of crypto that it lacks, which browsers
// have on secure pages.

import {webcrypto} from "node:crypto";

if (crypto.subtle === undefined) {
    Object.defineProperty(crypto, "subtle", {value: webcrypto.subtle});
}
