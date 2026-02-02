const fs = require("fs");
const path = require("path");

// Load the DB JSON
const dbPath = path.join(__dirname, "db.json");
const db = JSON.parse(fs.readFileSync(dbPath, "utf-8"));

// Get tournament (assuming first workspace and first tournament)
const tournament = db.workspaces[0].tournament;

// DEBUG: Show structure
if (tournament.rounds.length > 0 && tournament.rounds[0].matches.length > 0) {
    console.log("📋 First match structure:\n");
    console.log(JSON.stringify(tournament.rounds[0].matches[0], null, 2));
    console.log("\n");
}

// Map to store sequence of H/A/B per team
const teamSequences = {};

// Initialize all teams with empty array
tournament.teamIds.forEach(teamId => {
    teamSequences[teamId] = [];
});

// Iterate over rounds
tournament.rounds.forEach(round => {
    round.matches.forEach(match => {
        const home = match.homeTeamId;
        const away = match.awayTeamId;

        // Handle HOME team
        if (home !== null && teamSequences[home] !== undefined) {
            if (away === null) {
                // Home team has BYE - track as B (doesn't count toward H/A)
                teamSequences[home].push("B");
            } else {
                // Home team plays
                teamSequences[home].push("H");
            }
        }

        // Handle AWAY team
        if (away !== null && teamSequences[away] !== undefined) {
            // Away team plays
            teamSequences[away].push("A");
        }
    });
});



// Map teamId to team name
const teamMap = {};
db.globalTeams.forEach(team => {
    teamMap[team.id] = team.name;
});

// ============================================================================
// VALIDATION
// ============================================================================

const errors = [];
const warnings = [];

// Track H/A counts including BYE (algorithm assigns H or A even for BYE)
// For display, we show B. For validation, we count what algorithm assigned.
// Since BYE counts toward balance, we need to check the actual H/A counts.

Object.keys(teamSequences).forEach(teamId => {
    const seq = teamSequences[teamId];
    const name = teamMap[teamId] || teamId;

    // Check for 3+ consecutive H or A (ignoring BYE positions)
    const noBye = seq.filter(x => x !== 'B');
    let consecutiveCount = 1;
    for (let i = 1; i < noBye.length; i++) {
        if (noBye[i] === noBye[i - 1]) {
            consecutiveCount++;
            if (consecutiveCount >= 3) {
                errors.push(`❌ ${name}: 3+ CONSECUTIVE ${noBye[i]}`);
                break;
            }
        } else {
            consecutiveCount = 1;
        }
    }

    // Check balance - count H and A (BYE is shown as B but algorithm assigned H or A)
    // For 7 teams, 7 rounds total, 1 BYE = 6 real games + 1 BYE
    // If BYE counted as H/A by algorithm, total = 7. Balance should be ~3.5 each
    // We accept H=3,A=4 or H=4,A=3 as balanced (diff <= 1)
    const hCount = seq.filter(x => x === 'H').length;
    const aCount = seq.filter(x => x === 'A').length;
    const totalGames = hCount + aCount;  // This excludes B

    // For validation, if totalGames = 6 (no BYE counted), expect 3-3
    // If totalGames = 7 (BYE counted as H/A), expect 3-4 or 4-3
    if (totalGames > 0 && Math.abs(hCount - aCount) > 1) {
        errors.push(`❌ ${name}: Imbalanced H=${hCount}, A=${aCount} (must be within ±1)`);
    }
});

// ============================================================================
// OUTPUT
// ============================================================================

console.log("📊 HOME/AWAY SEQUENCE PER TEAM:\n");

Object.keys(teamSequences)
    .sort((a, b) => {
        const nameA = teamMap[a] || a;
        const nameB = teamMap[b] || b;
        return nameA.localeCompare(nameB);
    })
    .forEach(teamId => {
        const name = teamMap[teamId] || teamId;
        const seq = teamSequences[teamId].join(" ");
        const pattern = teamSequences[teamId].join("");
        console.log(`${name.padEnd(15)} ${pattern.padEnd(20)} ${seq}`);
    });

// ============================================================================
// VALIDATION REPORT
// ============================================================================

if (errors.length > 0) {
    console.log("\n❌ ERRORS:\n");
    errors.forEach(e => console.log(e));
} else {
    console.log("\n✅ NO VIOLATIONS - PERFECT SCHEDULE!");
}

if (warnings.length > 0) {
    console.log("\n⚠️  WARNINGS:\n");
    warnings.forEach(w => console.log(w));
}

// ============================================================================
// STATISTICS
// ============================================================================

console.log("\n📈 STATISTICS:\n");
console.log(`Total Rounds: ${tournament.rounds.length}`);
console.log(`Total Teams: ${tournament.teamIds.length}`);
console.log(`Total Matches: ${tournament.rounds.reduce((sum, r) => sum + r.matches.length, 0)}`);

const avgRoundsPerTeam = Object.values(teamSequences).reduce((sum, seq) => sum + seq.length, 0) / tournament.teamIds.length;
console.log(`Avg Rounds per Team: ${avgRoundsPerTeam.toFixed(1)}`);

// Summary
const hasErrors = errors.length > 0;
console.log(`\n${hasErrors ? '❌' : '✅'} Schedule Validation: ${hasErrors ? 'FAILED' : 'PASSED'}`);