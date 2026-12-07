// The lnsocket 0.3 API, unchanged: node examples/legacy.cjs
const LNSocket = require('lnsocket')

async function go() {
	const ln = await LNSocket()

	ln.genkey()
	await ln.connect_and_init("03f3c108ccd536b8526841f0a5c58212bb9e6584a1eb493080e7c1cc34f82dad71", "ln.damus.io:9735")

	const rune = "hfYByx-RDwdBfAK-vOWeOCDJVYlvKSioVKU_y7jccZU9MjkmbWV0aG9kPWdldGluZm8="
	const res = await ln.rpc({ method: "getinfo", rune })

	ln.destroy()
	console.log(res)
	return res
}

go()
