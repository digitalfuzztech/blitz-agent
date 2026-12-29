const category = process.argv[2]
console.error(`Execution category unavailable in this milestone: ${category}. No process or model request was started.`)
process.exitCode = 1
