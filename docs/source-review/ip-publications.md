# Public IP list membership

Each optional source downloads a fixed file over HTTPS. The device checks **one user-entered public IP** against the publication. A listed address produces a citation to the publisher. The program never calls the address, sends it to a list publisher, displays other addresses from the file, or treats membership as evidence of a person's identity. Tor exit relays carry traffic for multiple users.

| Publisher | Upstream comparison | Source Trace record |
| --- | --- | --- |
| blocklist.de | SpiderFoot uses the same public export | Exact address membership. [Publisher and update intervals](https://www.blocklist.de/en/export.html) |
| CINS Army | SpiderFoot uses the CINS Army list | Exact address membership. [CINS Army](https://cinsscore.com/) |
| Emerging Threats Open | SpiderFoot uses the same compromised-IP list | Exact address membership. [Proofpoint ET Open](https://rules.emergingthreats.net/) |
| GreenSnow | SpiderFoot uses the same IP list | Exact address membership. [Publisher](https://greensnow.co/) |
| Tor Project | SpiderFoot queries the Tor Project's Onionoo service | Exact address membership in the Tor Project’s current bulk exit list. [Tor Metrics](https://metrics.torproject.org/collector.html) |
| Spamhaus | SpiderFoot queries Spamhaus ZEN via DNS | Official DROP publication covering the address, with publication date. DROP and ZEN have different coverage. [DROP and use conditions](https://www.spamhaus.org/blocklists/do-not-route-or-peer/) |

The shipping app contains no IP-list contents. The native clients bound responses to 1 MiB and permit only the required paths and media types. Fixed lists are cached in memory for an hour, or a day for Spamhaus. A malformed or unavailable file is reported as a source error. The observation timestamp records when the app performed the comparison. A negative result only describes the file checked. Exit status and address ownership can change.
