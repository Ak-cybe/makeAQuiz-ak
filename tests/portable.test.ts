// @vitest-environment node
import {test,expect} from "vitest"
import {quizCategories} from "@/data/quizData"
import {encodePractice,decodePractice} from "@/classroom/portable"
test("static links round trip multilingual practice content without copying admin data",async()=>{
 const original={...quizCategories[0],name:"गणित • Practice",admin:"private"}
 const encoded=await encodePractice(original)
 const restored=await decodePractice(encoded)
 expect(restored.name).toBe(original.name)
 expect(restored.questions[0].correctAnswer).toBe(original.questions[0].correctAnswer)
 expect(restored).not.toHaveProperty("admin")
 expect(restored.id).not.toBe(original.id)
 await expect(decodePractice("broken!")).rejects.toThrow()
})
