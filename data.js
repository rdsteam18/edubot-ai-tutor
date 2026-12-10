const subjectMeta = {
  "Maths": {
    "icon": "🧮",
    "description": "Numbers & Logic"
  },
  "Science": {
    "icon": "🔬",
    "description": "Explore & Discover"
  },
  "English": {
    "icon": "📚",
    "description": "Language & Grammar"
  },
  "Computer Science": {
    "icon": "💻",
    "description": "Computers & Coding"
  },
  "Social Science": {
    "icon": "🌍",
    "description": "Society & History"
  },
  "Financial Literacy": {
    "icon": "💰",
    "description": "Money & Savings"
  },
  "Logical Reasoning": {
    "icon": "🧠",
    "description": "Think & Solve"
  },
  "AI & Technology": {
    "icon": "🤖",
    "description": "Future Skills"
  },
  "Communication Skills": {
    "icon": "🗣️",
    "description": "Speak with Confidence"
  }
};

const courseData = {
  "Maths": {
    "Beginner": [
      {
        "id": "math-addition",
        "title": "Addition & Subtraction Basics",
        "steps": [
          {
            "title": "Addition",
            "explanation": "Numbers ko jodna addition hai.",
            "example": "5 + 3 = 8."
          },
          {
            "title": "Subtraction",
            "explanation": "Numbers ko ghatana subtraction hai.",
            "example": "10 - 4 = 6."
          },
          {
            "title": "Number line",
            "explanation": "Positive number add karne par right move karo.",
            "example": "3 + 4 = 7."
          },
          {
            "title": "Shopping",
            "explanation": "Kharch ko total paise se subtract karo.",
            "example": "100 - 35 = ₹65."
          }
        ]
      },
      {
        "id": "math-multiplication",
        "title": "Multiplication Tables",
        "steps": [
          {
            "title": "Repeated addition",
            "explanation": "Multiplication equal groups ko jodna hai.",
            "example": "3 × 4 = 12."
          },
          {
            "title": "Table of 2",
            "explanation": "Har agla multiple 2 zyada hai.",
            "example": "2, 4, 6, 8."
          },
          {
            "title": "Order",
            "explanation": "Factors ka order badalne se product nahi badalta.",
            "example": "4 × 5 = 5 × 4."
          },
          {
            "title": "Shopping",
            "explanation": "Quantity ko unit price se multiply karo.",
            "example": "5 × ₹20 = ₹100."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "math-percentages",
        "title": "Percentages",
        "steps": [
          {
            "title": "Meaning",
            "explanation": "Percentage ka matlab per hundred hai.",
            "example": "25% = 25/100."
          },
          {
            "title": "Conversion",
            "explanation": "Fraction ko 100 se multiply karke percent nikalo.",
            "example": "1/2 = 50%."
          },
          {
            "title": "Amount",
            "explanation": "Amount × percent / 100 karo.",
            "example": "20% of 200 = 40."
          },
          {
            "title": "Discount",
            "explanation": "Original price se discount subtract karo.",
            "example": "₹500 par 10% off = ₹450."
          }
        ]
      },
      {
        "id": "math-interest",
        "title": "Simple Interest",
        "steps": [
          {
            "title": "Principal",
            "explanation": "Original borrowed ya invested amount principal hai.",
            "example": "₹1000 principal."
          },
          {
            "title": "Rate",
            "explanation": "Annual interest rate percent mein hota hai.",
            "example": "5% per year."
          },
          {
            "title": "Formula",
            "explanation": "SI = P × R × T / 100, T years mein.",
            "example": "1000 × 5 × 2 / 100 = ₹100."
          },
          {
            "title": "Total amount",
            "explanation": "Principal aur interest jodo.",
            "example": "1000 + 100 = ₹1100."
          }
        ]
      }
    ]
  },
  "Science": {
    "Beginner": [
      {
        "id": "science-body",
        "title": "Our Body",
        "steps": [
          {
            "title": "Heart",
            "explanation": "Heart blood pump karta hai.",
            "example": "Exercise mein heartbeat badh sakti hai."
          },
          {
            "title": "Lungs",
            "explanation": "Lungs oxygen lene aur carbon dioxide nikalne mein help karte hain.",
            "example": "Saans lena."
          },
          {
            "title": "Digestion",
            "explanation": "Digestive system food ko absorbable nutrients mein todta hai.",
            "example": "Stomach aur intestines."
          },
          {
            "title": "Brain",
            "explanation": "Brain body functions aur thinking coordinate karta hai.",
            "example": "Haath move karna."
          }
        ]
      },
      {
        "id": "science-plants",
        "title": "Plants Around Us",
        "steps": [
          {
            "title": "Roots",
            "explanation": "Roots water aur minerals absorb karti hain.",
            "example": "Carrot ki root."
          },
          {
            "title": "Stem",
            "explanation": "Stem support aur transport karta hai.",
            "example": "Rose stem."
          },
          {
            "title": "Leaves",
            "explanation": "Leaves light energy se food banati hain.",
            "example": "Photosynthesis."
          },
          {
            "title": "Flowers",
            "explanation": "Flowers reproduction mein help karte hain.",
            "example": "Pollination ke baad seeds ban sakte hain."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "science-force",
        "title": "Force & Motion",
        "steps": [
          {
            "title": "Force",
            "explanation": "Push ya pull force hai.",
            "example": "Door push karna."
          },
          {
            "title": "Motion",
            "explanation": "Position time ke saath badle to motion hai.",
            "example": "Moving bicycle."
          },
          {
            "title": "Speed",
            "explanation": "Speed = distance / time.",
            "example": "100 m / 20 s = 5 m/s."
          },
          {
            "title": "Friction",
            "explanation": "Friction surfaces ke relative motion ko oppose karta hai.",
            "example": "Brakes cycle slow karte hain."
          }
        ]
      },
      {
        "id": "science-acids",
        "title": "Acids & Bases",
        "steps": [
          {
            "title": "Acids",
            "explanation": "Acidic solutions blue litmus ko red karte hain.",
            "example": "Lemon juice acidic hai."
          },
          {
            "title": "Bases",
            "explanation": "Basic solutions red litmus ko blue karte hain.",
            "example": "Soap solution often basic hai."
          },
          {
            "title": "pH",
            "explanation": "Ordinary aqueous solutions mein pH 7 neutral at 25°C hai.",
            "example": "Pure water."
          },
          {
            "title": "Neutralization",
            "explanation": "Acid aur base react karke aam taur par salt aur water banate hain.",
            "example": "HCl + NaOH → NaCl + H2O."
          }
        ]
      }
    ]
  },
  "English": {
    "Beginner": [
      {
        "id": "english-grammar",
        "title": "Basic Grammar (Nouns & Verbs)",
        "steps": [
          {
            "title": "Noun",
            "explanation": "Noun person, place, thing ya idea ka naam hai.",
            "example": "Ahmedabad is a city."
          },
          {
            "title": "Verb",
            "explanation": "Verb action ya state batata hai.",
            "example": "She runs."
          },
          {
            "title": "Proper noun",
            "explanation": "Specific name proper noun hai.",
            "example": "India."
          },
          {
            "title": "Sentence",
            "explanation": "Subject aur verb milkar basic sentence bana sakte hain.",
            "example": "Birds fly."
          }
        ]
      },
      {
        "id": "english-conversation",
        "title": "Daily Conversation",
        "steps": [
          {
            "title": "Greeting",
            "explanation": "Conversation polite greeting se start karo.",
            "example": "Good morning!"
          },
          {
            "title": "Request",
            "explanation": "Please aur could use karke request polite banao.",
            "example": "Could you help me, please?"
          },
          {
            "title": "Thanks",
            "explanation": "Help milne par gratitude express karo.",
            "example": "Thank you."
          },
          {
            "title": "Clarification",
            "explanation": "Samajh na aaye to repeat karne ko bolo.",
            "example": "Could you repeat that?"
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "english-tenses",
        "title": "Tenses",
        "steps": [
          {
            "title": "Present simple",
            "explanation": "Habits aur general facts ke liye use hota hai.",
            "example": "She reads daily."
          },
          {
            "title": "Past simple",
            "explanation": "Completed past action ke liye use hota hai.",
            "example": "She read yesterday."
          },
          {
            "title": "Future simple",
            "explanation": "Will + base verb future action bata sakta hai.",
            "example": "She will read tomorrow."
          },
          {
            "title": "Present continuous",
            "explanation": "Am/is/are + verb-ing ongoing action batata hai.",
            "example": "She is reading now."
          }
        ]
      },
      {
        "id": "english-letter",
        "title": "Letter Writing",
        "steps": [
          {
            "title": "Purpose",
            "explanation": "Letter ka purpose pehle decide karo.",
            "example": "Leave application."
          },
          {
            "title": "Greeting",
            "explanation": "Recipient ke hisaab se salutation choose karo.",
            "example": "Dear Sir or Madam."
          },
          {
            "title": "Body",
            "explanation": "Main message clear aur concise rakho.",
            "example": "I request leave for two days."
          },
          {
            "title": "Closing",
            "explanation": "Polite closing aur name likho.",
            "example": "Yours faithfully, Asha."
          }
        ]
      }
    ]
  },
  "Computer Science": {
    "Beginner": [
      {
        "id": "computer-basics",
        "title": "Computer Fundamentals",
        "steps": [
          {
            "title": "Hardware",
            "explanation": "Physical parts hardware hain.",
            "example": "Keyboard."
          },
          {
            "title": "Software",
            "explanation": "Programs aur instructions software hain.",
            "example": "Text editor."
          },
          {
            "title": "CPU",
            "explanation": "CPU instructions execute karta hai.",
            "example": "Calculation process karna."
          },
          {
            "title": "Memory",
            "explanation": "RAM temporary working memory hai; storage files retain karta hai.",
            "example": "RAM vs SSD."
          }
        ]
      },
      {
        "id": "computer-internet",
        "title": "Internet Basics",
        "steps": [
          {
            "title": "Network",
            "explanation": "Connected devices network banate hain.",
            "example": "Home Wi-Fi."
          },
          {
            "title": "Internet",
            "explanation": "Internet networks ka global network hai.",
            "example": "Website access."
          },
          {
            "title": "Browser",
            "explanation": "Browser web pages open karta hai.",
            "example": "Firefox."
          },
          {
            "title": "URL",
            "explanation": "URL resource ka address hai.",
            "example": "https://example.com."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "computer-python",
        "title": "Python Variables & Data Types",
        "steps": [
          {
            "title": "Variable",
            "explanation": "Variable name kisi value ko refer karta hai.",
            "example": "age = 18."
          },
          {
            "title": "Integer",
            "explanation": "Int whole numbers represent karta hai.",
            "example": "count = 5."
          },
          {
            "title": "String",
            "explanation": "Str text represent karta hai.",
            "example": "name = 'Asha'."
          },
          {
            "title": "Boolean and float",
            "explanation": "Bool True/False aur float decimal values represent karte hain.",
            "example": "active = True; price = 2.5."
          }
        ]
      },
      {
        "id": "computer-loops",
        "title": "Programming Loops",
        "steps": [
          {
            "title": "For loop",
            "explanation": "For loop iterable ke items par repeat karta hai.",
            "example": "for x in [1, 2]: print(x)."
          },
          {
            "title": "Range",
            "explanation": "range stop value include nahi karta.",
            "example": "range(3) gives 0, 1, 2."
          },
          {
            "title": "While loop",
            "explanation": "Condition true hone tak while repeat karta hai.",
            "example": "while n < 3: n += 1."
          },
          {
            "title": "Break",
            "explanation": "break nearest loop se exit karta hai.",
            "example": "if x == 2: break."
          }
        ]
      }
    ]
  },
  "Social Science": {
    "Beginner": [
      {
        "id": "social-india",
        "title": "India and Its Diversity",
        "steps": [
          {
            "title": "Languages",
            "explanation": "India mein bahut si languages boli jaati hain.",
            "example": "Gujarati, Hindi, Tamil."
          },
          {
            "title": "Culture",
            "explanation": "Food, art aur traditions region ke hisaab se vary karte hain.",
            "example": "Garba Gujarat ki tradition hai."
          },
          {
            "title": "Geography",
            "explanation": "India mein mountains, plains aur coasts hain.",
            "example": "Himalayas aur coastal Kerala."
          },
          {
            "title": "Respect",
            "explanation": "Diversity ka respect inclusive society banata hai.",
            "example": "Different festivals ko respect karna."
          }
        ]
      },
      {
        "id": "social-geography",
        "title": "Basic Geography",
        "steps": [
          {
            "title": "Maps",
            "explanation": "Map place ka scaled representation hai.",
            "example": "City map."
          },
          {
            "title": "Directions",
            "explanation": "North, south, east, west cardinal directions hain.",
            "example": "Sun generally east mein rise hota hai."
          },
          {
            "title": "Landforms",
            "explanation": "Mountains, plains aur plateaus landforms hain.",
            "example": "Deccan Plateau."
          },
          {
            "title": "Water bodies",
            "explanation": "Rivers, lakes aur oceans water bodies hain.",
            "example": "Indian Ocean."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "social-constitution",
        "title": "Indian Constitution",
        "steps": [
          {
            "title": "Constitution",
            "explanation": "Constitution governance ka fundamental framework hai.",
            "example": "Government powers define karta hai."
          },
          {
            "title": "Rights",
            "explanation": "Fundamental rights constitutional protections dete hain.",
            "example": "Equality before law."
          },
          {
            "title": "Duties",
            "explanation": "Fundamental duties responsible citizenship guide karti hain.",
            "example": "Environment protect karna."
          },
          {
            "title": "Institutions",
            "explanation": "Legislature laws banati hai, executive implement aur judiciary interpret karti hai.",
            "example": "Courts disputes resolve karti hain."
          }
        ]
      },
      {
        "id": "social-democracy",
        "title": "Democracy & Government",
        "steps": [
          {
            "title": "Democracy",
            "explanation": "Democracy mein people governance mein participate karte hain.",
            "example": "Representatives elect karna."
          },
          {
            "title": "Elections",
            "explanation": "Elections representatives choose karne ka method hain.",
            "example": "Voting."
          },
          {
            "title": "Accountability",
            "explanation": "Public institutions ko decisions ke liye accountable hona chahiye.",
            "example": "Public questions aur audits."
          },
          {
            "title": "Participation",
            "explanation": "Citizens lawful ways se public issues mein participate kar sakte hain.",
            "example": "Community meeting."
          }
        ]
      }
    ]
  },
  "Financial Literacy": {
    "Beginner": [
      {
        "id": "finance-money",
        "title": "Understanding Money",
        "steps": [
          {
            "title": "Exchange",
            "explanation": "Money goods aur services exchange karne ka medium hai.",
            "example": "₹20 se notebook."
          },
          {
            "title": "Value",
            "explanation": "Money prices compare karne mein help karta hai.",
            "example": "₹30 vs ₹40."
          },
          {
            "title": "Needs and wants",
            "explanation": "Needs essential hain, wants optional ho sakti hain.",
            "example": "Food vs extra toy."
          },
          {
            "title": "Change",
            "explanation": "Payment minus price se change milta hai.",
            "example": "₹100 - ₹70 = ₹30."
          }
        ]
      },
      {
        "id": "finance-saving",
        "title": "Saving & Budgeting",
        "steps": [
          {
            "title": "Income",
            "explanation": "Income received money hai.",
            "example": "₹1000 allowance."
          },
          {
            "title": "Expense",
            "explanation": "Expense spent money hai.",
            "example": "₹300 groceries."
          },
          {
            "title": "Budget",
            "explanation": "Budget income aur expenses ka plan hai.",
            "example": "₹1000 mein ₹700 expenses plan."
          },
          {
            "title": "Savings",
            "explanation": "Income se expenses subtract karne par remaining amount savings ho sakta hai.",
            "example": "₹1000 - ₹700 = ₹300."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "finance-banking",
        "title": "Banking & Digital Payments",
        "steps": [
          {
            "title": "Bank account",
            "explanation": "Account money hold aur transactions mein help karta hai.",
            "example": "Savings account."
          },
          {
            "title": "UPI",
            "explanation": "UPI supported accounts ke beech digital payments enable karta hai.",
            "example": "QR payment."
          },
          {
            "title": "PIN safety",
            "explanation": "PIN aur OTP kisi ke saath share mat karo.",
            "example": "Unknown caller ko OTP nahi dena."
          },
          {
            "title": "Verification",
            "explanation": "Payment se pehle recipient aur amount verify karo.",
            "example": "QR name check karo."
          }
        ]
      },
      {
        "id": "finance-investment",
        "title": "Investment Basics",
        "steps": [
          {
            "title": "Investment",
            "explanation": "Future return ki expectation se money allocate karna investment hai.",
            "example": "Diversified fund."
          },
          {
            "title": "Risk",
            "explanation": "Investment value gir bhi sakti hai.",
            "example": "Market price decline."
          },
          {
            "title": "Diversification",
            "explanation": "Different assets mein spread risk reduce kar sakta hai, eliminate nahi.",
            "example": "Multiple asset types."
          },
          {
            "title": "Time horizon",
            "explanation": "Goal tak ka time investment choice ko affect karta hai.",
            "example": "Short-term goal vs long-term goal."
          }
        ]
      }
    ]
  },
  "Logical Reasoning": {
    "Beginner": [
      {
        "id": "logic-patterns",
        "title": "Number Patterns",
        "steps": [
          {
            "title": "Addition pattern",
            "explanation": "Fixed difference se sequence grow kar sakti hai.",
            "example": "2, 4, 6, 8."
          },
          {
            "title": "Subtraction pattern",
            "explanation": "Fixed amount subtract ho sakta hai.",
            "example": "20, 15, 10, 5."
          },
          {
            "title": "Multiplication pattern",
            "explanation": "Har term same factor se multiply ho sakti hai.",
            "example": "2, 4, 8, 16."
          },
          {
            "title": "Squares",
            "explanation": "Square numbers n × n hote hain.",
            "example": "1, 4, 9, 16."
          }
        ]
      },
      {
        "id": "logic-analogy",
        "title": "Analogies",
        "steps": [
          {
            "title": "Relationship",
            "explanation": "Analogy do pairs ka same relation compare karti hai.",
            "example": "Hand : glove :: foot : shoe."
          },
          {
            "title": "Function",
            "explanation": "Object aur use ka relation dekho.",
            "example": "Pen : writing."
          },
          {
            "title": "Category",
            "explanation": "Item aur group ka relation dekho.",
            "example": "Rose : flower."
          },
          {
            "title": "Opposite",
            "explanation": "Opposite meanings compare karo.",
            "example": "Hot : cold."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "logic-coding",
        "title": "Coding & Decoding",
        "steps": [
          {
            "title": "Letter shift",
            "explanation": "Har letter ko fixed positions shift karo.",
            "example": "A + 1 = B."
          },
          {
            "title": "Reverse",
            "explanation": "Letters reverse karke code bana sakte hain.",
            "example": "CAT → TAC."
          },
          {
            "title": "Number mapping",
            "explanation": "A=1, B=2 se letters map karo.",
            "example": "CAB = 3,1,2."
          },
          {
            "title": "Decode",
            "explanation": "Encoding rule ko reverse karke original nikalo.",
            "example": "D → C for +1 code."
          }
        ]
      },
      {
        "id": "logic-directions",
        "title": "Direction Sense",
        "steps": [
          {
            "title": "Cardinal directions",
            "explanation": "North, east, south, west main directions hain.",
            "example": "Map mein north often top hai."
          },
          {
            "title": "Right turn",
            "explanation": "North face karte hue right turn east hai.",
            "example": "N → E."
          },
          {
            "title": "Left turn",
            "explanation": "North face karte hue left turn west hai.",
            "example": "N → W."
          },
          {
            "title": "Opposite movement",
            "explanation": "Equal opposite moves cancel hote hain.",
            "example": "5 m north then 5 m south = start."
          }
        ]
      }
    ]
  },
  "AI & Technology": {
    "Beginner": [
      {
        "id": "ai-intro",
        "title": "What is Artificial Intelligence?",
        "steps": [
          {
            "title": "AI meaning",
            "explanation": "AI systems tasks perform karte hain jo intelligence se associated hain.",
            "example": "Image classification."
          },
          {
            "title": "Data",
            "explanation": "Many AI models examples se patterns learn karte hain.",
            "example": "Photos se categories learn karna."
          },
          {
            "title": "Prediction",
            "explanation": "Model learned patterns se output estimate karta hai.",
            "example": "Spam classification."
          },
          {
            "title": "Limitations",
            "explanation": "AI output galat ho sakta hai, verify karo.",
            "example": "Generated facts check karna."
          }
        ]
      },
      {
        "id": "ai-safety",
        "title": "Digital Safety",
        "steps": [
          {
            "title": "Passwords",
            "explanation": "Long unique passwords use karo.",
            "example": "Password manager."
          },
          {
            "title": "Phishing",
            "explanation": "Fake messages credentials chura sakte hain.",
            "example": "Fake login link."
          },
          {
            "title": "Privacy",
            "explanation": "Personal details unnecessary share mat karo.",
            "example": "OTP private rakho."
          },
          {
            "title": "Updates",
            "explanation": "Software updates security fixes de sakte hain.",
            "example": "Browser update."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "ai-prompts",
        "title": "Prompt Engineering Basics",
        "steps": [
          {
            "title": "Goal",
            "explanation": "Prompt mein desired task clearly likho.",
            "example": "Explain fractions."
          },
          {
            "title": "Context",
            "explanation": "Audience aur background specify karo.",
            "example": "For a beginner student."
          },
          {
            "title": "Constraints",
            "explanation": "Length, format aur limits batao.",
            "example": "Four bullet points in Hinglish."
          },
          {
            "title": "Iteration",
            "explanation": "Output check karke prompt refine karo.",
            "example": "Add one example per point."
          }
        ]
      },
      {
        "id": "ai-ethics",
        "title": "AI Ethics & Responsible Use",
        "steps": [
          {
            "title": "Fairness",
            "explanation": "AI unfair patterns reproduce kar sakta hai.",
            "example": "Biased training examples."
          },
          {
            "title": "Privacy",
            "explanation": "Personal data responsibly handle karo.",
            "example": "Sensitive details redact karo."
          },
          {
            "title": "Transparency",
            "explanation": "AI use aur limitations clear batao.",
            "example": "AI-generated draft label karna."
          },
          {
            "title": "Oversight",
            "explanation": "Important decisions mein human review rakho.",
            "example": "Human checks automated result."
          }
        ]
      }
    ]
  },
  "Communication Skills": {
    "Beginner": [
      {
        "id": "comm-intro",
        "title": "Self Introduction",
        "steps": [
          {
            "title": "Opening",
            "explanation": "Polite greeting se start karo.",
            "example": "Hello, good morning."
          },
          {
            "title": "Identity",
            "explanation": "Relevant name aur role batao.",
            "example": "I am Asha, a student."
          },
          {
            "title": "Skills",
            "explanation": "Relevant interests ya skills mention karo.",
            "example": "I enjoy coding."
          },
          {
            "title": "Closing",
            "explanation": "Short confident closing rakho.",
            "example": "Thank you for listening."
          }
        ]
      },
      {
        "id": "comm-listening",
        "title": "Active Listening",
        "steps": [
          {
            "title": "Attention",
            "explanation": "Speaker par attention rakho.",
            "example": "Phone side mein rakho."
          },
          {
            "title": "Clarify",
            "explanation": "Unclear point par question pucho.",
            "example": "Do you mean tomorrow?"
          },
          {
            "title": "Paraphrase",
            "explanation": "Main point apne words mein repeat karo.",
            "example": "So the deadline is Friday."
          },
          {
            "title": "Respect",
            "explanation": "Speaker ko finish karne do.",
            "example": "Interrupt na karo."
          }
        ]
      }
    ],
    "Intermediate": [
      {
        "id": "comm-speaking",
        "title": "Public Speaking",
        "steps": [
          {
            "title": "Structure",
            "explanation": "Opening, main points aur conclusion plan karo.",
            "example": "Topic intro then examples."
          },
          {
            "title": "Delivery",
            "explanation": "Clear pace aur audible voice use karo.",
            "example": "Pause after key points."
          },
          {
            "title": "Practice",
            "explanation": "Speech rehearse karke timing check karo.",
            "example": "Practice with timer."
          },
          {
            "title": "Audience",
            "explanation": "Audience ke level ke hisaab se language choose karo.",
            "example": "Beginners ke liye simple words."
          }
        ]
      },
      {
        "id": "comm-interview",
        "title": "Interview Skills",
        "steps": [
          {
            "title": "Preparation",
            "explanation": "Role aur organization research karo.",
            "example": "Job description read karo."
          },
          {
            "title": "Examples",
            "explanation": "Skills ko real examples se explain karo.",
            "example": "College project describe karo."
          },
          {
            "title": "STAR",
            "explanation": "Situation, Task, Action, Result structure use karo.",
            "example": "Project challenge aur outcome batao."
          },
          {
            "title": "Professionalism",
            "explanation": "Time par aao aur honest answers do.",
            "example": "Unknown answer admit karo."
          }
        ]
      }
    ]
  }
};
