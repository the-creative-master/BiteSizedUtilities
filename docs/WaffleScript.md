# WaffleScript

> **Nothing in the kitchen runs this as of 1.4.7.** The Utility Studio was the only host
> WaffleScript ever had, and the studio has been deleted — the bench, its elements, its
> panels and its library of example utilities. `waffle-script.js` stays in the repository:
> DOM-free, still under test, imported by nothing. A parser with no UI is a small thing to
> revive and a language nobody wrote down is not, which is why this document stays too.
> What follows describes the language as it is in that file, not a feature you can reach
> from the kitchen.

WaffleScript is a small scripting language for building utilities in BiteSizedUtilities.

You don't write a traditional program. You give Elements things to do, one line at a time, and they all run at the same time.

If you have used Scratch before, the brain will feel familiar. The words are different on purpose.

> **Element = Sprite, but for BSU.**
> **Stage = Backdrop, but for BSU.**

No v2. Just WaffleScript.

---

## 1. The Big Idea

A utility is made of two kinds of things:

| Thing | What it is | What it does |
| --- | --- | --- |
| **Stage** | The background | Holds the whole utility, holds global variables, can change color |
| **Element** | A piece inside the utility | A Box, a Button, a Result field, anything that does stuff |

**Execution rule that changes everything:**

> One line at a time **per Element**, but **ALL Elements at once**.

WaffleScript does NOT wait for a variable to get input. It does NOT wait for another Element to finish. It just runs.

If you want Elements to wait for each other, you use flags. That is what `IsQuiz` and `IsCorrect` are for.

---

## 2. Stage vs Element

### Stage

- The background of the utility.
- You can change its color.
- **Every variable defined on the Stage becomes global by default.**
- Other Elements can read Stage variables.

### Element

- One UI piece: `Box`, `Button`, `Result`, `Quiz`, etc.
- Each Element runs its own lines, in order, top to bottom.
- Variables made inside an Element are local to that Element unless you explicitly save them to the Stage.

Do not use `Sprite` or `Backdrop` in WaffleScript. The words are `Element` and `Stage`.

---

## 3. Variables

This is the rule people trip on first:

> **When you DEFINE a variable, you do NOT use `Var.`**
> **When you CALL a variable, you DO use `Var.`**

### Defining

```text
DefineVariable-Input
DefineVariable-Num1
DefineVariable-Num2
DefineVariable-Model-CurrentModel
DefineVariable-IsQuiz
DefineVariable-IsCorrect
```

No spaces. `DefineVariable` + `-` + name.

`DefineVariable-Model-CurrentModel` is special. It means: use whatever model is currently selected for BYOK. You don't hardcode a model name, you point at `CurrentModel`.

### Calling

```text
Var.Input
Var.Num1
Var.Num2
Var.Result
Var.IsQuiz
Var.IsCorrect
```

If you write just `Input` when you mean to use the value, it won't work. Calling needs `Var.`

### Quick set

You will also see this shorthand for setting a flag:

```text
IsQuiz_0
IsQuiz_1
IsCorrect = 0
IsCorrect = 1
```

`IsQuiz_0` = quiz hasn't started.
`IsQuiz_1` = quiz has started.
`IsCorrect = 0` = not answered correctly yet.
`IsCorrect = 1` = answered correctly.

### Saving to Stage vs Element

This is how you control scope:

```text
SaveTo_Input
SaveAs_Input
```

- `SaveTo_Input` — Write to a Stage global. Other Elements can see it.
- `SaveAs_Input` — Write to an Element-local variable. Only this Element sees it.

Example:

```text
SaveAs_Input.Text_Hello
```

Saves the text `Hello` into the variable `Input`, locally.

And to let an Element see variables saved by another Element or Button:

```text
FetchAllVariables
```

---

## 4. Input

### Ask, then save

```text
AskUserForInput
SaveInputAs_Input
```

- `AskUserForInput` — Pops up an input prompt and waits for the user to type.
- `SaveInputAs_Input` — Saves whatever was just typed as `Input`.
- `SaveInputAs_Num1` / `SaveInputAs_Num2` — Same thing, but saves it as `Num1` or `Num2`.

---

## 5. Display — The Separate Line Rule

> **Display MUST be on its own separate line.**
> **Display can NEVER be on the same line as save / calculate.**

This is a hard rule, not a style tip.

### Display in this Element

```text
Display_Hello
Display_Not a number!
DisplayInput
```

- `Display_Hello` — Shows `Hello` in the Element you're currently in.
- General rule: `Display_` + whatever you want to show.
- `DisplayInput` — Shows the saved variable `Input`. Must be on its own line.

### Display in another Element

```text
DisplayInElement_Box - Input
DisplayInElement_Box - Quiz
DisplayInElement_Box - Result
DisplayInElement_Button - String.Correct!
```

- `DisplayInElement_Box - Input` — Shows `Input` in a *different* Element called `Box`.
- `DisplayInElement_Button - String.Correct!` — Shows the text `Correct!` in the Element called `Button`.

---

## 6. Events

```text
OnButtonClick
```

Runs the lines under it when that button is clicked.

Example structure:

```text
Element: Button
  OnButtonClick
  AskUserForInput
  SaveInputAs_Input
```

---

## 7. Logic and Waiting

Because all Elements run at once, you don't use `wait`. You use checks and flags.

### If / Otherwise

```text
If Input.NotInteger
Display_Not a number!
Otherwise
DisplayInput
```

- `If Input.NotInteger` — Checks if `Input` is NOT a whole number. If true, run the next line.
- `If Input1HasCharacters and Input2HasCharacters` — Checks if both have something typed in them.
- `If Input.NotCaseSensitive = Paris` — Checks if `Input` equals `Paris`, ignoring capital / lowercase.
- `Otherwise` — Runs if the `If` above it was false. Like an `else`.

### Waiting with flags

```text
While IsQuiz = 0 - Pass
When IsQuiz = 1
WaitUntil - IsCorrect = 1
```

- `While IsQuiz = 0 - Pass` — While `IsQuiz` is 0, do nothing. Just wait.
- `When IsQuiz = 1` — When `IsQuiz` becomes 1, run the lines under it.
- `WaitUntil - IsCorrect = 1` — Pause this Element until `IsCorrect` becomes 1.

This is how you make one Element wait for a Button, a Quiz, or another Element without freezing the whole utility.

---

## 8. Math and Functions

```text
Function.Add(Input1, Input2)
SaveOutputAs_Result
```

- `Function.Add(Input1, Input2)` — Adds `Input1` + `Input2` together.
- `SaveOutputAs_Result` — Saves whatever the Function just output as variable `Result`.

Then you display it on its own line:

```text
DisplayInElement_Box - Result
```

---

## 9. Quiz and Style

```text
Quiz_String.What Is The Capital Of France?
ChangeElementColor - Green
```

- `Quiz_String.What Is The Capital Of France?` — Creates a quiz question with that text.
- `ChangeElementColor - Green` — Changes this Element's color to green. Great for a correct answer.

---

## 10. Model and BYOK

WaffleScript has a built-in idea for AI utilities:

```text
DefineVariable-Model-CurrentModel
```

- `Model` is the variable.
- `CurrentModel` means: use the model the user currently has selected in BYOK.
- You don't lock the utility to one model. If the user switches their BYOK model, the utility follows.

That is why defining uses no `Var.` but calling it later would be `Var.Model`.

---

## 11. Full Examples

### Example 1: Name Greeter

**Element: Button**

```text
OnButtonClick
AskUserForInput
SaveInputAs_Input
SaveTo_Input
```

**Element: Box**

```text
FetchAllVariables
While IsQuiz = 0 - Pass
Display_Hello
DisplayInput
```

What happens: Button asks for a name, saves it to the Stage. Box waits, then shows it.

### Example 2: Addition Calculator

**Element: Button**

```text
OnButtonClick
AskUserForInput
SaveInputAs_Num1
AskUserForInput
SaveInputAs_Num2
Function.Add(Input1, Input2)
SaveOutputAs_Result
SaveTo_Result
```

**Element: Box**

```text
FetchAllVariables
If Input.NotInteger
Display_Not a number!
Otherwise
DisplayInElement_Box - Result
```

What happens: Two numbers go in, the Function adds them, `Result` is saved to the Stage, Box shows it. Display stays on its own line.

### Example 3: Capital Quiz

**Element: Quiz**

```text
Quiz_String.What Is The Capital Of France?
IsQuiz_1
AskUserForInput
SaveInputAs_Input
If Input.NotCaseSensitive = Paris
IsCorrect = 1
Otherwise
IsCorrect = 0
```

**Element: Box**

```text
FetchAllVariables
WaitUntil - IsCorrect = 1
DisplayInElement_Button - String.Correct!
ChangeElementColor - Green
```

What happens: Quiz starts, sets `IsQuiz` to 1. Box does nothing until `IsCorrect` becomes 1, then celebrates. No Element blocks the others — they coordinate with flags.

---

## 12. Cheat Sheet

| What you want | Write this |
| --- | --- |
| Define a variable | `DefineVariable-Input` |
| Call a variable | `Var.Input` |
| Save to Stage global | `SaveTo_Input` |
| Save to Element local | `SaveAs_Input` |
| Ask for input | `AskUserForInput` |
| Save typed input | `SaveInputAs_Input` |
| Show text here | `Display_Hello` |
| Show variable here | `DisplayInput` |
| Show variable elsewhere | `DisplayInElement_Box - Input` |
| Run on click | `OnButtonClick` |
| If / Else | `If ...` / `Otherwise` |
| Wait with flag | `While IsQuiz = 0 - Pass` / `WaitUntil - IsCorrect = 1` |
| Add numbers | `Function.Add(Input1, Input2)` |
| Save function output | `SaveOutputAs_Result` |
| Make quiz question | `Quiz_String.What Is The Capital Of France?` |
| Use current BYOK model | `DefineVariable-Model-CurrentModel` |
| Let Element see all variables | `FetchAllVariables` |

---

## 13. Common Mistakes

**1. Using Scratch words**
Wrong: `Sprite`, `Backdrop`
Right: `Element`, `Stage`

**2. Forgetting `Var.` when calling**
Wrong: `DisplayInput` when you mean the value in a different context, or `Input` alone
Right: `Var.Input`

**3. Adding `Var.` when defining**
Wrong: `DefineVariable-Var.Input`
Right: `DefineVariable-Input`

**4. Putting Display on the same line as save/calculate**
Wrong: `SaveOutputAs_Result DisplayInElement_Box - Result`
Right: Two lines:
```text
SaveOutputAs_Result
DisplayInElement_Box - Result
```

**5. Expecting WaffleScript to wait**
It won't. All Elements run at once. If you need waiting, use `IsQuiz`, `IsCorrect`, `While - Pass`, or `WaitUntil`.

**6. Forgetting `FetchAllVariables`**
If an Element needs a variable saved by another Button, fetch first.

---

## 14. What Comes Next

WaffleScript is for utilities first.

**WaffleScriptG** is the planned follow-up for games, after WaffleScript. Same brain — Elements running at once, flags for waiting — but tuned for game logic instead of utility logic.

For now: build utilities, keep Display on its own line, keep Stage variables global, and let flags do the waiting.
