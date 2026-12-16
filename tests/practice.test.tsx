import {describe,it,expect,vi,afterEach} from 'vitest'
import {render,screen,cleanup,fireEvent,act} from '@testing-library/react'
import {QuizCreator} from '@/pages/QuizCreator'
import {QuizPlayer} from '@/pages/QuizPlayer'
import {quizCategories} from '@/data/quizData'
vi.mock('@/hooks/useSoundEffects',()=>({useSoundEffects:()=>({play:vi.fn()})}))
afterEach(()=>{cleanup();vi.useRealTimers()})
describe('practice screens',()=>{
 it('keeps multi-digit questions together and never saves a stale paste from the CSV tab',()=>{
  const save=vi.fn()
  render(<QuizCreator onSaveQuiz={save} onClose={()=>{}}/>)
  fireEvent.change(screen.getByLabelText(/Quiz Name/),{target:{value:'Test'}})
  fireEvent.change(screen.getByLabelText(/Paste quiz questions/),{target:{value:'10. Two plus two?\nA) 3\nB) 4\nAnswer: B\n11. Three plus three?\nA) 6 ✓\nB) 7'}})
  expect(screen.getByRole('button',{name:/Save Quiz/})).toBeEnabled()
  fireEvent.mouseDown(screen.getByRole('tab',{name:'CSV Upload'}),{button:0,ctrlKey:false})
  expect(screen.getByRole('button',{name:/Add Questions/})).toBeDisabled()
  expect(save).not.toHaveBeenCalled()
 })
 it('counts immediately and excludes a pause from answer time',()=>{
  vi.useFakeTimers()
  const complete=vi.fn()
  render(<QuizPlayer category={{...quizCategories[0],questions:quizCategories[0].questions.slice(0,1)}} onComplete={complete} onQuit={()=>{}}/>)
  act(()=>vi.advanceTimersByTime(2000))
  fireEvent.click(screen.getByRole('button',{name:'Pause'}))
  act(()=>vi.advanceTimersByTime(10000))
  fireEvent.click(screen.getByRole('button',{name:/Resume/}))
  fireEvent.click(screen.getAllByRole('radio')[0])
  expect(screen.getByText('1 answered')).toBeInTheDocument()
  fireEvent.click(screen.getByRole('button',{name:'See Results'}))
  expect(complete.mock.calls[0][1]).toEqual(2)
 })
})

it("rejects missing and duplicate choices instead of inventing blank answers", () => {
  const save = vi.fn();
  render(<QuizCreator onSaveQuiz={save} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText(/Quiz Name/), {target:{value:"Quiz"}});
  for (const value of [
    "1. Which option?\nA) First\nB) Second\nAnswer: D",
    "1. Which option?\nA) First\nA) Second\nAnswer: A",
  ]) {
    fireEvent.change(screen.getByLabelText(/Paste quiz questions/), {target:{value}});
    expect(screen.queryByRole("button", { name:/Save Quiz/ })).not.toBeInTheDocument();
  }
});

it("requires the displayed whole-second timer range before saving", () => {
  render(<QuizCreator onSaveQuiz={vi.fn()} onClose={() => {}} />);
  fireEvent.change(screen.getByLabelText(/Quiz Name/), {target:{value:"Test"}});
  fireEvent.change(screen.getByLabelText(/Paste quiz questions/), {target:{value:"1. Two plus two?\nA) 3\nB) 4\nAnswer: B"}});
  const timer = screen.getByLabelText(/Time per Question/);
  for (const value of ["", "9", "121", "11.5"]) {
    fireEvent.change(timer, {target:{value}});
    expect(screen.getByRole("button",{name:/Save Quiz/})).toBeDisabled();
  }
  fireEvent.change(timer, {target:{value:"30"}});
  expect(screen.getByRole("button",{name:/Save Quiz/})).toBeEnabled();
});
