"use strict";
const mendExamples = {
  photos: {
    title: "Photo sheets",
    file: "sheets.py",
    task: "How many sheets do we need to print every photo? Each sheet has a fixed number of slots.",
    input: "photos · slots",
    output: "sheets",
    src: "images, slots = map(int, input().split())\nprint(images // slots)",
    tests: [
      ["12 4", "3"],
      ["7 4", "2"],
      ["4 3", "2"],
    ],
  },
  rides: {
    title: "Van hire",
    file: "hire.py",
    task: "Everyone needs a seat. A van costs a flat fee, even if it leaves with seats to spare. Calculate the total.",
    input: "riders · seats · fee",
    output: "total",
    src: "riders, seats, fare = map(int, input().split())\nvans = riders // seats\nprint(vans * fare)",
    tests: [
      ["22 6 12", "48"],
      ["9 3 7", "21"],
      ["5 8 11", "11"],
    ],
  },
  budget: {
    title: "Tickets",
    file: "tickets.py",
    task: "How many whole tickets can you buy without going over budget?",
    input: "budget · price",
    output: "tickets",
    src: "budget, price = map(int, input().split())\nprint(budget // price)",
    tests: [
      ["13 5", "2"],
      ["8 4", "2"],
      ["3 6", "0"],
    ],
  },
  height: {
    title: "The height limit",
    file: "ride.py",
    task: "Riders whose height reaches the minimum can go on the ride. The output is case sensitive.",
    input: "height · minimum",
    output: "admit?",
    src: "height, minimum = map(int, input().split())\nif height <= minimum:\n    print('No')\nelse:\n    print('Yes')",
    tests: [
      ["136 140", "No"],
      ["152 140", "Yes"],
      ["140 140", "Yes"],
    ],
  },
  custom: {
    title: "Your code",
    file: "my_script.py",
    task: "Edit the script and give it expected outputs. Short integer programs work best.",
    input: "input",
    output: "expected",
    src: "n = int(input())\nprint(n - 1)",
    tests: [
      ["5", "6"],
      ["0", "1"],
    ],
  },
};
if (typeof module !== "undefined" && module.exports) module.exports = { mendExamples };
