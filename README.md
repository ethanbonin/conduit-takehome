# Take Home Technical Thought Process


### Getting Started

Current Time: 2:40PM, May 24th, 2026

I am going to be writing down my thoughts and architecture decisions as I move foward. From the start, reading the background and explanatation, I am going to need an DB and user association with account / transactions. 

I am going to keep my CLAUDE.md up to date to expedite development and keep relevant architecture decisions.

From here on out, I'll be using git to keep track of my changes and to keep my development bite sizes. You'll be able to track my thought process along side this read me as we move forward. 

### .claude commands and skills

I added my commands and skills folders inside .claude. This is to keep development consistent across the board while I develope this app out. There are 1 command and 4 skills I've created that I use on a daily basis for everyday development. 

- SKILL `commit`: I created this skill because I wanted to keep my commit messages clean, consistent and too the point. It uses conventional commits. Whenever I finish a ticket/batch of work/feature, I use this skill. 
- SKILL `verify-code-changes`: After running the implementation phase of `commands/magic`, I want claude to do a cursory check to ensure that all unit tests are passing (with coverage thresholds met via vitest), linting is throwing 0 errors, and the TypeScript build (`tsc`) is succeeding. 
- SKILL `no-checks`: I created this skill because `verify-code-changes` is complete overkill and claude does not need to invoke the above skill. Say, implementing a fix for a className on a button doesn't necessarily need a unit testing and linting. 
- COMMAND `magic`: This is my go to command. It immediately puts claude into plan mode, spawns two planning agents in parallel (one optimizing for pragmatic simplicity, one for robustness), resolves any open questions with me, and only writes code after I approve the synthesized plan. Claude then runs `verify-code-changes` to confirm lint, tests, and build all still pass.

#### Docs folder

For this project, I created a /docs folder to keep relevant architecture and design decisions inside there so I could properly reference them as I move forward. **The major** reason I added this: As a developer, you need to make sure other developers can come behind you and pick up the code base at any given time. With that being said, I've started using a plugin called `claude-md-management:revise-code-md` by Anthropic. There is now no excuses why you're commits can't be clean and your documentation up to date! 


### Why Fastify vs Express

It was for 2 reasons I chose Fastify over express. 1. Fastify comes out of the box for typescript setup. 2. I've used express.js with and without typescript for a decade. Because the requirements didn't specify that I had to use express, I thought I would explore with Fastify. From my understanding, it uses schema-based serialization out of the gate. 

### Why PNPM vs NPM

I used `yarn` for many years. It was beautiful. It had some many useful features that npm did not have at the time... Then I was introduced to pnpm for monorepo development (workspaces) and it made my life so much better. Currently at Prahsys we do not use monorepos, but it's my go to dependency manager for any project. 